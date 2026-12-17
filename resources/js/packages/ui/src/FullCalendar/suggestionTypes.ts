export interface CalendarSuggestion {
    /** Stable identity across refetches; also used as the Vue key. */
    id: string;
    start: string;
    end: string;
    description: string;
    projectName?: string | null;
    projectColor?: string | null;
    /** Why this was suggested — surfaced on hover. */
    hint?: string | null;
    /** Prefills the create modal when the suggestion is opened. */
    projectId?: string | null;
    taskId?: string | null;
    billable?: boolean;
    /** Tag ids, set when tags are picked before adding. */
    tags?: string[];
}
