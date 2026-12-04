import {
    createApiClient,
    type ApiBody,
    type ApiClient,
    type ApiQueries,
    type ApiResponse,
} from './client';
import { apiAxios } from './mutator';

export type {
    ApiAlias,
    ApiBody,
    ApiClient,
    ApiClientOptions,
    ApiOperation,
    ApiPathParams,
    ApiQueries,
    ApiRequestConfig,
    ApiResponse,
} from './client';
export { apiAxios, apiRequest, type ApiRequestOptions } from './mutator';

/** Functions per operation, e.g. `getProjects({ organization }, { archived: 'false' })` */
export * from './generated/endpoints';

/** All schemas of the OpenAPI spec, e.g. `Schemas.TimeEntryResource` */
export type * as Schemas from './generated/endpoints.schemas';

/** @deprecated Was the Zodios API definition, use `ApiClient` or `ApiResponse<'getProjects'>` instead */
export type SolidTimeApi = ApiClient;

export type InvitationsIndexResponse = ApiResponse<'getInvitations'>;

export type CreateInvitationBody = ApiBody<'invite'>;

export type Invitation = InvitationsIndexResponse['data'][0];

export type TimeEntryResponse = ApiResponse<'getTimeEntries'>;
export type TimeEntry = TimeEntryResponse['data'][0];
export type TimeEntryType = TimeEntry['type'];

export type CreateTimeEntryBody = ApiBody<'createTimeEntry'>;

export type UpdateMultipleTimeEntriesBody = ApiBody<'updateMultipleTimeEntries'>;

export type UpdateMultipleTimeEntriesChangeset = UpdateMultipleTimeEntriesBody['changes'];

export type ProjectResponse = ApiResponse<'getProjects'>;
export type Project = ProjectResponse['data'][0];

export type CreateProjectBody = ApiBody<'createProject'>;

export type UpdateProjectBody = ApiBody<'updateProject'>;

export type ProjectMemberResponse = ApiResponse<'getProjectMembers'>;

export type CreateProjectMemberBody = ApiBody<'createProjectMember'>;

export type UpdateProjectMemberBody = ApiBody<'updateProjectMember'>;

export type ProjectMember = ProjectMemberResponse['data'][0];

export type CreateTaskBody = ApiBody<'createTask'>;

export type CreateClientBody = ApiBody<'createClient'>;
export type UpdateClientBody = ApiBody<'updateClient'>;

export type TagIndexResponse = ApiResponse<'getTags'>;
export type Tag = TagIndexResponse['data'][0];

export type TaskIndexResponse = ApiResponse<'getTasks'>;
export type Task = TaskIndexResponse['data'][0];

export type UpdateTaskBody = ApiBody<'updateTask'>;

export type ClientIndexResponse = ApiResponse<'getClients'>;
export type Client = ClientIndexResponse['data'][0];

export type MemberIndexResponse = ApiResponse<'getMembers'>;
export type Member = MemberIndexResponse['data'][0];

export type UpdateMemberBody = ApiBody<'updateMember'>;

export type InviteMemberBody = ApiBody<'invite'>;
export type MemberRole = InviteMemberBody['role'];

export type CreateTagBody = ApiBody<'createTag'>;
export type UpdateTagBody = ApiBody<'updateTag'>;

export type ImportType = ApiResponse<'getImporters'>['data'][0];
export type ImportReport = ApiResponse<'importData'>;

export type ReportingResponse = ApiResponse<'getAggregatedTimeEntries'>;

export type AggregatedTimeEntries = ReportingResponse['data'];
export type GroupedDataEntries = ReportingResponse['data']['grouped_data'];

export type TimeEntriesQueryParams = ApiQueries<'getTimeEntries'>;

export type AggregatedTimeEntriesQueryParams = ApiQueries<'getAggregatedTimeEntries'> & {
    start: string;
    end: string;
    rounding_type?: string;
    rounding_minutes?: number;
};

export type OrganizationResponse = ApiResponse<'getOrganization'>;

export type Organization = ApiResponse<'getOrganization'>['data'];

export type UpdateOrganizationBody = ApiBody<'updateOrganization'>;

export type MyMemberships = ApiResponse<'getMyMemberships'>['data'];

export type MyMembership = MyMemberships[0];

export type OrganizationExportResponse = ApiResponse<'exportOrganization'>;

export type ReportIndexResponse = ApiResponse<'getReports'>;

export type CreateReportBody = ApiBody<'createReport'>;
export type UpdateReportBody = ApiBody<'updateReport'>;
export type CreateReportBodyProperties = CreateReportBody['properties'];
export type Report = ReportIndexResponse['data'][0];

export type GoalIndexResponse = ApiResponse<'getGoals'>;
export type Goal = GoalIndexResponse['data'][0];
export type GoalFilters = Goal['filters'];
export type GoalProgress = Goal['progress'];
export type GoalComparison = Goal['comparison'];
export type GoalPeriod = Goal['period'];
export type GoalType = Goal['type'];
export type GoalWeekStart = Goal['week_start'];
export type Weekday = GoalWeekStart;
export type GoalStatus = GoalProgress['status'];
export type CreateGoalBody = ApiBody<'createGoal'>;
export type UpdateGoalBody = ApiBody<'updateGoal'>;

export type ApiTokenIndexResponse = ApiResponse<'getApiTokens'>;

export type CreateApiTokenBody = ApiBody<'createApiToken'>;
export type ApiToken = ApiTokenIndexResponse['data'][0];

export type DetailedInvoiceResponse = ApiResponse<'getInvoice'>;

export type DetailedInvoice = DetailedInvoiceResponse['data'];

export type InvoiceIndexEntry = ApiResponse<'getInvoices'>['data'][0];
export type InvoiceRecipient = ApiResponse<'getInvoiceRecipients'>['data'][0];
export type InvoiceRecipientBody = ApiBody<'createInvoiceRecipient'>;

export type UpdateInvoiceSettings = ApiBody<'updateInvoiceSettings'>;

export type CreateInvoiceBody = ApiBody<'createInvoice'>;

export type UpdateInvoiceBody = ApiBody<'updateInvoice'>;

export type User = ApiResponse<'getMe'>['data'];
export type UpdateUserBody = ApiBody<'updateUser'>;
export type DeleteUserBody = ApiBody<'deleteUser'>;
export type DeleteOrganizationBody = ApiBody<'deleteOrganization'>;

const api: ApiClient = createApiClient('/api', { axiosInstance: apiAxios });

export { createApiClient, api };
