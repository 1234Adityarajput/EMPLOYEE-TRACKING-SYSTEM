"use client";

import { useEffect, useState } from "react";
import { Save, UserPlus, X } from "lucide-react";
import type {
  DepartmentRead,
  EmployeeCreatePayload,
  EmployeeDetailRead,
  EmployeeListItem,
  EmploymentStatus,
  EmploymentType,
  TrackingPolicy,
  WorkLocation,
} from "@/types/employee-management";

interface EmployeeFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialEmployee?: EmployeeDetailRead | null;
  departments: DepartmentRead[];
  managers: EmployeeListItem[];
  onClose: () => void;
  onSubmit: (payload: EmployeeCreatePayload) => Promise<void>;
}

const TIMEZONE_OPTIONS = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Lisbon",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
];

export function EmployeeFormModal({
  open,
  mode,
  initialEmployee,
  departments,
  managers,
  onClose,
  onSubmit,
}: EmployeeFormModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");

  const [departmentId, setDepartmentId] = useState("");
  const [designation, setDesignation] = useState("");
  const [employmentType, setEmploymentType] =
    useState<EmploymentType>("full_time");
  const [reportingManagerId, setReportingManagerId] = useState("");
  const [reportingManagerName, setReportingManagerName] = useState("");
  const [joiningDate, setJoiningDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [workLocation, setWorkLocation] = useState<WorkLocation>("remote");
  const [employmentStatus, setEmploymentStatus] =
    useState<EmploymentStatus>("active");

  const [workSchedule, setWorkSchedule] = useState(
    "Mon-Fri · 09:00 - 18:00"
  );
  const [dailyWorkingHours, setDailyWorkingHours] = useState(8);
  const [timezone, setTimezone] = useState("UTC");
  const [trackingPolicy, setTrackingPolicy] =
    useState<TrackingPolicy>("standard");

  const [loginEmail, setLoginEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isAccountActive, setIsAccountActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);

    if (mode === "edit" && initialEmployee) {
      setFirstName(initialEmployee.first_name);
      setLastName(initialEmployee.last_name);
      setProfilePhotoUrl(initialEmployee.profile_photo_url ?? "");
      setEmail(initialEmployee.email);
      setPhoneNumber(initialEmployee.phone_number ?? "");
      setEmployeeCode(initialEmployee.employee_code);
      setDepartmentId(initialEmployee.department_id);
      setDesignation(initialEmployee.designation);
      setEmploymentType(initialEmployee.employment_type);
      setReportingManagerId(initialEmployee.reporting_manager_id ?? "");
      setReportingManagerName(initialEmployee.reporting_manager_name ?? "");
      setJoiningDate(initialEmployee.joining_date);
      setWorkLocation(initialEmployee.work_location);
      setEmploymentStatus(initialEmployee.employment_status);
      setWorkSchedule(
        initialEmployee.work_configuration?.work_schedule ??
          "Mon-Fri · 09:00 - 18:00"
      );
      setDailyWorkingHours(
        initialEmployee.work_configuration?.daily_working_hours ?? 8
      );
      setTimezone(initialEmployee.work_configuration?.timezone ?? "UTC");
      setTrackingPolicy(
        initialEmployee.work_configuration?.tracking_policy ?? "standard"
      );
      setLoginEmail(initialEmployee.login_email);
      setPassword("");
      setIsAccountActive(initialEmployee.is_account_active);
    } else {
      setFirstName("");
      setLastName("");
      setProfilePhotoUrl("");
      setEmail("");
      setPhoneNumber("");
      setEmployeeCode(`EMP-${Math.floor(1100 + Math.random() * 8800)}`);
      setDepartmentId(departments[0]?.id ?? "");
      setDesignation("");
      setEmploymentType("full_time");
      setReportingManagerId("");
      setReportingManagerName("");
      setJoiningDate(new Date().toISOString().slice(0, 10));
      setWorkLocation("remote");
      setEmploymentStatus("active");
      setWorkSchedule("Mon-Fri · 09:00 - 18:00");
      setDailyWorkingHours(8);
      setTimezone("UTC");
      setTrackingPolicy("standard");
      setLoginEmail("");
      setPassword("");
      setIsAccountActive(true);
    }
  }, [open, mode, initialEmployee, departments]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!firstName.trim() || !lastName.trim()) {
      setFormError("First name and last name are required.");
      return;
    }
    if (!emailRegex.test(email.trim())) {
      setFormError("Please enter a valid work email address.");
      return;
    }
    const resolvedLoginEmail = (loginEmail.trim() || email.trim()).toLowerCase();
    if (!emailRegex.test(resolvedLoginEmail)) {
      setFormError("Please enter a valid login email address.");
      return;
    }
    if (!departmentId) {
      setFormError("Please create or select a department first.");
      return;
    }
    if (!employeeCode.trim() || !designation.trim()) {
      setFormError("Employee ID and Designation are required.");
      return;
    }
    const trimmedPassword = password.trim();
    if (mode === "create" && trimmedPassword.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    if (mode === "edit" && trimmedPassword.length > 0 && trimmedPassword.length < 8) {
      setFormError("New password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        employee_code: employeeCode.trim().toUpperCase(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        profile_photo_url: profilePhotoUrl.trim() || null,
        email: email.trim().toLowerCase(),
        phone_number: phoneNumber.trim() || null,
        department_id: departmentId,
        designation: designation.trim(),
        employment_type: employmentType,
        reporting_manager_id: reportingManagerId || null,
        reporting_manager_name: reportingManagerName.trim() || null,
        joining_date: joiningDate,
        work_location: workLocation,
        employment_status: employmentStatus,
        work_configuration: {
          work_schedule: workSchedule.trim(),
          daily_working_hours: Number(dailyWorkingHours),
          timezone,
          tracking_policy: trackingPolicy,
        },
        login_email: resolvedLoginEmail,
        ...(trimmedPassword ? { password: trimmedPassword } : {}),
        is_account_active: isAccountActive,
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to save employee record."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const initials =
    `${firstName.trim()[0] ?? ""}${lastName.trim()[0] ?? ""}`.toUpperCase() ||
    "EM";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#352C28]/45 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg border border-[#E9DED2] bg-[#FAF7F2] shadow-[0_18px_44px_-14px_rgba(73,58,52,0.2)]"
      >
        <div className="flex items-center justify-between border-b border-[#E9DED2] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-4 w-4 text-[#B88B72]" />
            <div>
              <h2 className="text-sm font-semibold text-[#352C28]">
                {mode === "create" ? "Add Employee" : "Edit Employee Profile"}
              </h2>
              <p className="text-[11px] text-[#776B63]">
                Fields marked with <span className="text-[#BB6666]">*</span> are
                required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs"
        >
          {formError ? (
            <div className="rounded-md border border-[#BB6666]/35 bg-[#BB6666]/10 px-3.5 py-2.5 text-[#9E4949]">
              {formError}
            </div>
          ) : null}

          {/* 1. Personal Information */}
          <div className="space-y-3">
            <div className="border-b border-[#E9DED2] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8A614A]">
              Personal Information
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  First Name <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Aarav"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Last Name <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Mehta"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Employee ID <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  placeholder="EMP-1004"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 font-mono text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Work Email <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEmail(val);
                    if (mode === "create" && (!loginEmail || loginEmail === email)) {
                      setLoginEmail(val);
                    }
                  }}
                  placeholder="aarav.mehta@company.com"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1 555 014 2200"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Profile Photo URL (Optional)
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#D5B9A9] bg-[#E8D9C7]/55 text-[10px] font-semibold text-[#352C28]">
                    {initials}
                  </div>
                  <input
                    type="url"
                    value={profilePhotoUrl}
                    onChange={(e) => setProfilePhotoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Employment Information */}
          <div className="space-y-3">
            <div className="border-b border-[#E9DED2] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8A614A]">
              Employment Information
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Department <span className="text-[#BB6666]">*</span>
                </label>
                <select
                  required
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  {departments.length === 0 ? (
                    <option value="">No departments available</option>
                  ) : (
                    departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Designation <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Senior Software Engineer"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Employment Type <span className="text-[#BB6666]">*</span>
                </label>
                <select
                  value={employmentType}
                  onChange={(e) =>
                    setEmploymentType(e.target.value as EmploymentType)
                  }
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  <option value="full_time">Full-Time</option>
                  <option value="part_time">Part-Time</option>
                  <option value="contract">Contract</option>
                  <option value="intern">Intern</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Reporting Manager
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Select reporting manager"
                    value={reportingManagerId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setReportingManagerId(val);
                      const found = managers.find((m) => m.id === val);
                      if (found) setReportingManagerName(found.full_name);
                    }}
                    className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  >
                    <option value="">External / Custom</option>
                    {managers
                      .filter((m) => m.id !== initialEmployee?.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={reportingManagerName}
                    onChange={(e) => {
                      setReportingManagerName(e.target.value);
                      if (!e.target.value) setReportingManagerId("");
                    }}
                    placeholder="Manager name"
                    className="rounded-md border border-[#E9DED2] bg-white px-2.5 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Joining Date <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Work Location <span className="text-[#BB6666]">*</span>
                </label>
                <select
                  value={workLocation}
                  onChange={(e) =>
                    setWorkLocation(e.target.value as WorkLocation)
                  }
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  <option value="remote">Remote (WFH)</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">Onsite</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Employment Status <span className="text-[#BB6666]">*</span>
                </label>
                <select
                  value={employmentStatus}
                  onChange={(e) =>
                    setEmploymentStatus(e.target.value as EmploymentStatus)
                  }
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  <option value="active">Active</option>
                  <option value="probation">Probation</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. Work Configuration */}
          <div className="space-y-3">
            <div className="border-b border-[#E9DED2] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8A614A]">
              Work Configuration
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Work Schedule <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={workSchedule}
                  onChange={(e) => setWorkSchedule(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Daily Working Hours <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={16}
                  required
                  value={dailyWorkingHours}
                  onChange={(e) => setDailyWorkingHours(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Time Zone <span className="text-[#BB6666]">*</span>
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Tracking Policy <span className="text-[#BB6666]">*</span>
                </label>
                <select
                  value={trackingPolicy}
                  onChange={(e) =>
                    setTrackingPolicy(e.target.value as TrackingPolicy)
                  }
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                >
                  <option value="standard">Standard (Visible Tray Notice)</option>
                  <option value="strict_wfh">Strict WFH (Periodic Capture)</option>
                  <option value="flexible">Flexible (Time & App Only)</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
            </div>
          </div>

          {/* 4. Account Information */}
          <div className="space-y-3">
            <div className="border-b border-[#E9DED2] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8A614A]">
              Account Information
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Login Email <span className="text-[#BB6666]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="aarav.mehta@company.com"
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#352C28]">
                  Password{" "}
                  {mode === "create" && (
                    <span className="text-[#BB6666]">*</span>
                  )}
                </label>
                <input
                  type="password"
                  required={mode === "create"}
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "create"
                      ? "Min 8 characters (agent login)"
                      : "Leave blank to keep current password"
                  }
                  className="w-full rounded-md border border-[#E9DED2] bg-white px-3 py-2 text-[#352C28] focus:border-[#D5B9A9] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="flex w-full cursor-pointer items-center justify-between rounded-md border border-[#E9DED2] bg-white px-3 py-2">
                  <span className="font-medium text-[#352C28]">
                    Account Active
                  </span>
                  <input
                    type="checkbox"
                    checked={isAccountActive}
                    onChange={(e) => setIsAccountActive(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E9DED2] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-[#E9DED2] bg-[#E8D9C7]/55 px-3.5 py-2 font-medium text-[#352C28] hover:bg-[#E8D9C7]/75 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#C99591] px-4 py-2 font-medium text-white hover:bg-[#B98283] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {submitting
                  ? "Saving..."
                  : mode === "create"
                    ? "Save Employee"
                    : "Save Changes"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
