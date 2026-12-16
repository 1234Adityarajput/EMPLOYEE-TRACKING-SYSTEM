export type UsageClassification =
  | "productive"
  | "neutral"
  | "unproductive"
  | "unclassified";

export type DateRangeFilter = "today" | "yesterday" | "7d" | "30d" | "custom";

export interface UsageTrendPoint {
  date: string;
  productive_seconds: number;
  neutral_seconds: number;
  unproductive_seconds: number;
  unclassified_seconds: number;
  total_seconds: number;
}

export interface CategoryBreakdownItem {
  category: UsageClassification;
  duration_seconds: number;
  percentage: number;
}

export interface ApplicationSummaryResponse {
  total_applications_detected: number;
  productive_seconds: number;
  neutral_seconds: number;
  unproductive_seconds: number;
  unclassified_seconds: number;
  total_usage_seconds: number;
  productivity_percentage: number;
  most_used_application: string | NoneOrString;
  most_used_duration_seconds: number;
  distribution: CategoryBreakdownItem[];
  daily_trend: UsageTrendPoint[];
  methodology_note: string;
}

type NoneOrString = string | null;

export interface ApplicationItemSummary {
  application_id: string | null;
  application_name: string;
  executable_name: string;
  category_label: string;
  classification: UsageClassification;
  total_duration_seconds: number;
  employee_count: number;
  last_used_at: string;
  usage_percentage: number;
}

export interface ApplicationListResponse {
  items: ApplicationItemSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ApplicationUsageTimelineRecord {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  work_session_id: string | null;
  application_id: string | null;
  application_name: string;
  executable_name: string;
  process_id: number | null;
  category: UsageClassification;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
}

export interface ApplicationEmployeeBreakdown {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  duration_seconds: number;
  percentage: number;
  last_used_at: string;
}

export interface ApplicationDetailResponse {
  application_id: string;
  application_name: string;
  executable_name: string;
  category_label: string;
  classification: UsageClassification;
  description: string | null;
  total_duration_seconds: number;
  employee_count: number;
  daily_trend: UsageTrendPoint[];
  employees: ApplicationEmployeeBreakdown[];
}

export interface ApplicationClassificationRead {
  id: string;
  application_id: string;
  executable_name: string;
  application_name: string;
  department_id: string | null;
  department_name: string | null;
  category_label: string;
  productivity: UsageClassification;
  description: string | null;
  is_active: boolean;
  updated_at: string;
}

export interface ClassificationHistoryRead {
  id: string;
  target_type: "application" | "website";
  target_key: string;
  department_id: string | null;
  department_name: string | null;
  previous_category: UsageClassification | null;
  new_category: UsageClassification;
  reason: string | null;
  changed_at: string;
}

export interface EmployeeApplicationUsageResponse {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  start_date: string;
  end_date: string;
  total_usage_seconds: number;
  productive_seconds: number;
  neutral_seconds: number;
  unproductive_seconds: number;
  unclassified_seconds: number;
  productivity_percentage: number;
  timeline: ApplicationUsageTimelineRecord[];
}

export interface DepartmentUsageAnalyticsItem {
  department_id: string;
  department_name: string;
  employee_count: number;
  productive_seconds: number;
  neutral_seconds: number;
  unproductive_seconds: number;
  unclassified_seconds: number;
  total_usage_seconds: number;
  productivity_percentage: number;
}

export interface DepartmentUsageAnalyticsResponse {
  items: DepartmentUsageAnalyticsItem[];
  total_usage_seconds: number;
  overall_productivity_percentage: number;
}

export interface WebsiteSummaryResponse {
  total_domains_detected: number;
  total_website_seconds: number;
  productive_seconds: number;
  neutral_seconds: number;
  unproductive_seconds: number;
  unclassified_seconds: number;
  productivity_percentage: number;
  most_visited_domain: string | null;
  most_visited_duration_seconds: number;
  distribution: CategoryBreakdownItem[];
  daily_trend: UsageTrendPoint[];
}

export interface WebsiteItemSummary {
  website_domain_id: string | null;
  domain: string;
  browser_names: string[];
  category_label: string;
  classification: UsageClassification;
  total_duration_seconds: number;
  employee_count: number;
  last_used_at: string;
  usage_percentage: number;
}

export interface WebsiteListResponse {
  items: WebsiteItemSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface WebsiteUsageTimelineRecord {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  work_session_id: string | null;
  domain: string;
  browser_name: string;
  browser_executable: string;
  category: UsageClassification;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
}

export interface WebsiteClassificationRead {
  id: string;
  website_domain_id: string;
  domain: string;
  department_id: string | null;
  department_name: string | null;
  category_label: string;
  productivity: UsageClassification;
  description: string | null;
  is_active: boolean;
  updated_at: string;
}

export interface EmployeeWebsiteUsageResponse {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  start_date: string;
  end_date: string;
  total_website_seconds: number;
  productive_seconds: number;
  neutral_seconds: number;
  unproductive_seconds: number;
  productivity_percentage: number;
  timeline: WebsiteUsageTimelineRecord[];
}
