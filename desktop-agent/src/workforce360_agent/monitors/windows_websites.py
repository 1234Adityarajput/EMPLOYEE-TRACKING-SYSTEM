import re
from dataclasses import dataclass
from datetime import UTC, datetime

from workforce360_agent.monitors.windows_apps import ForegroundAppSample

SUPPORTED_BROWSERS: dict[str, str] = {
    "msedge.exe": "Microsoft Edge",
    "chrome.exe": "Google Chrome",
    "firefox.exe": "Mozilla Firefox",
    "brave.exe": "Brave Browser",
    "opera.exe": "Opera",
}

_PRIVATE_KEYWORDS = ("inprivate", "incognito", "private browsing")
_DOMAIN_PATTERN = re.compile(r"\b([a-z0-9-]+(?:\.[a-z0-9-]+)+)\b", re.IGNORECASE)

# Recognized domain hints derived transparently from standard OS browser window labels without capturing full URLs
_KNOWN_PLATFORM_DOMAINS: dict[str, str] = {
    "github": "github.com",
    "gitlab": "gitlab.com",
    "jira": "atlassian.net",
    "confluence": "atlassian.net",
    "figma": "figma.com",
    "notion": "notion.so",
    "slack": "slack.com",
    "stack overflow": "stackoverflow.com",
    "google docs": "docs.google.com",
    "google sheets": "sheets.google.com",
    "google drive": "drive.google.com",
    "youtube": "youtube.com",
    "linkedin": "linkedin.com",
    "netflix": "netflix.com",
    "reddit": "reddit.com",
    "chatgpt": "chatgpt.com",
    "linear": "linear.app",
    "vercel": "vercel.com",
}


@dataclass(frozen=True)
class ActiveWebsiteSample:
    domain: str
    browser_name: str
    browser_executable: str


@dataclass(frozen=True)
class CompletedWebsiteSegment:
    domain: str
    browser_name: str
    browser_executable: str
    started_at: datetime
    ended_at: datetime
    duration_seconds: int


def extract_approved_browser_domain(
    sample: ForegroundAppSample | None,
) -> ActiveWebsiteSample | None:
    """Extract only domain hostname (zero full URLs, paths, query params, or private browsing)."""
    if sample is None:
        return None
    exe = sample.executable_name.lower()
    if exe not in SUPPORTED_BROWSERS:
        return None

    title = sample.window_title_for_privacy_check or ""
    lower_title = title.lower()
    if any(priv in lower_title for priv in _PRIVATE_KEYWORDS):
        return None

    # First check explicit hostnames visible in browser tab title (strip any trailing browser name)
    match = _DOMAIN_PATTERN.search(lower_title)
    if match:
        candidate = match.group(1).lstrip("www.")
        if "." in candidate and not candidate.endswith((".exe", ".png", ".pdf", ".json", ".py", ".ts")):
            return ActiveWebsiteSample(
                domain=candidate,
                browser_name=SUPPORTED_BROWSERS[exe],
                browser_executable=exe,
            )

    for keyword, domain in _KNOWN_PLATFORM_DOMAINS.items():
        if keyword in lower_title:
            return ActiveWebsiteSample(
                domain=domain,
                browser_name=SUPPORTED_BROWSERS[exe],
                browser_executable=exe,
            )

    return None


class WindowsWebsiteDomainTracker:
    """Tracks domain-level time spent in supported browsers during active work sessions."""

    def __init__(self) -> None:
        self.current_site: ActiveWebsiteSample | None = None
        self._segment_started_at: datetime | None = None

    def reset(self) -> None:
        self.current_site = None
        self._segment_started_at = None

    def poll_from_app(
        self,
        app_sample: ForegroundAppSample | None,
        *,
        enabled: bool = True,
        now: datetime | None = None,
    ) -> CompletedWebsiteSegment | None:
        ts = now or datetime.now(UTC)
        next_site = extract_approved_browser_domain(app_sample) if enabled else None

        if self.current_site is None or self._segment_started_at is None:
            if next_site is not None:
                self.current_site = next_site
                self._segment_started_at = ts
            return None

        same_site = (
            next_site is not None
            and next_site.domain == self.current_site.domain
            and next_site.browser_executable == self.current_site.browser_executable
        )
        if same_site:
            return None

        duration = max(1, int((ts - self._segment_started_at).total_seconds()))
        finished = CompletedWebsiteSegment(
            domain=self.current_site.domain,
            browser_name=self.current_site.browser_name,
            browser_executable=self.current_site.browser_executable,
            started_at=self._segment_started_at,
            ended_at=ts,
            duration_seconds=duration,
        )
        self.current_site = next_site
        self._segment_started_at = ts if next_site is not None else None
        return finished

    def flush(self, now: datetime | None = None) -> CompletedWebsiteSegment | None:
        if self.current_site is None or self._segment_started_at is None:
            return None
        ts = now or datetime.now(UTC)
        duration = int((ts - self._segment_started_at).total_seconds())
        if duration < 1:
            return None
        finished = CompletedWebsiteSegment(
            domain=self.current_site.domain,
            browser_name=self.current_site.browser_name,
            browser_executable=self.current_site.browser_executable,
            started_at=self._segment_started_at,
            ended_at=ts,
            duration_seconds=duration,
        )
        self._segment_started_at = ts
        return finished
