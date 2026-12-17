export type DepartmentStatus = "active" | "inactive";
export type EmploymentType = "full_time" | "part_time" | "contract" | "intern";
export type WorkLocation = "remote" | "hybrid" | "onsite";
export type EmploymentStatus = "active" | "probation" | "on_leave" | "inactive";
export type TrackingPolicy = "standard" | "strict_wfh" | "flexible" | "disabled";
export type DeviceConnectionStatus = "connected" | "idle" | "offline";
export type DeviceRegistrationStatus = "active" | "pending" | "revoked";

export interface DepartmentRead {
  id: string;
  name: string;
  description: string | null;
  head_name: string | null;
  status: DepartmentStatus;
  employee_count: number;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface DepartmentPayload {
  name: string;
  description?: string | null;
  head_name?: string | null;
  status: DepartmentStatus;
}

export interface DepartmentListResponse {
  items: DepartmentRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface WorkConfigurationPayload {
  work_schedule: string;
  daily_working_hours: number;
  timezone: string;
  tracking_policy: TrackingPolicy;
}

export interface WorkConfigurationRead extends WorkConfigurationPayload {
  id: string;
  employee_id: string;
  created_at: string;
  updated_at: string;
}

export interface EmployeeDeviceAssignPayload {
  device_name: string;
  device_identifier: string;
  os_name: string;
  os_version?: string | null;
  agent_version: string;
}

export interface EmployeeDeviceRead {
  id: string;
  employee_id: string;
  device_name: string;
  device_identifier: string;
  os_name: string;
  os_version: string | null;
  agent_version: string;
  last_seen_at: string | null;
  connection_status: DeviceConnectionStatus;
  registration_status: DeviceRegistrationStatus;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeListItem {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  profile_photo_url: string | null;
  email: string;
  phone_number: string | null;
  department_id: string;
  department_name: string;
  designation: string;
  employment_type: EmploymentType;
  reporting_manager_id: string | null;
  reporting_manager_name: string | null;
  joining_date: string;
  work_location: WorkLocation;
  employment_status: EmploymentStatus;
  login_email: string;
  is_account_active: boolean;
  devices_count: number;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface EmployeeDetailRead extends EmployeeListItem {
  work_configuration: WorkConfigurationRead | null;
  devices: EmployeeDeviceRead[];
}

export interface EmployeeCreatePayload {
  employee_code: string;
  first_name: string;
  last_name: string;
  profile_photo_url?: string | null;
  email: string;
  phone_number?: string | null;
  department_id: string;
  designation: string;
  employment_type: EmploymentType;
  reporting_manager_id?: string | null;
  reporting_manager_name?: string | null;
  joining_date: string;
  work_location: WorkLocation;
  employment_status: EmploymentStatus;
  work_configuration: WorkConfigurationPayload;
  login_email?: string;
  password?: string;
  is_account_active: boolean;
}

export type EmployeeUpdatePayload = Partial<EmployeeCreatePayload>;

export interface EmployeeKpiSummary {
  total_employees: number;
  active_employees: number;
  inactive_employees: number;
  departments_count: number;
  remote_employees: number;
}

export interface EmployeeListResponse {
  items: EmployeeListItem[];
  summary: EmployeeKpiSummary;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type EmployeeSortField =
  | "created_at"
  | "full_name"
  | "employee_code"
  | "joining_date"
  | "department"
  | "employment_status";

export interface EmployeeQueryParams {
  search?: string;
  department_id?: string;
  employment_type?: EmploymentType | "";
  employment_status?: EmploymentStatus | "";
  is_account_active?: boolean | null;
  sort_by?: EmployeeSortField;
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}
