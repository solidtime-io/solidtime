export interface CalendarSuggestion {
    /** Stable identity across refetches; also used as the Vue key. */
    id: string;
    start: string;
    end: string;
    description: string;
    projectName?: string | null;
    projectColor?: string | null;
    /** Shown as the card title when there is no project, e.g. the name of the rule behind it */
    title?: string | null;
    /** Why this was suggested — surfaced on hover. */
    hint?: string | null;
    /** Prefills the create modal when the suggestion is opened. */
    projectId?: string | null;
    taskId?: string | null;
    billable?: boolean;
}
