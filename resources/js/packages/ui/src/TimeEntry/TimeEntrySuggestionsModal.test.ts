import { shallowMount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import TimeEntrySuggestionsModal from './TimeEntrySuggestionsModal.vue';
import type { CalendarSuggestion } from '@/packages/ui/src/FullCalendar/suggestionTypes';

const suggestions: CalendarSuggestion[] = [
    {
        id: 's-1',
        start: '2026-07-14T09:00:00Z',
        end: '2026-07-14T10:00:00Z',
        description: 'Report writing',
    },
    {
        id: 's-2',
        start: '2026-07-14T11:00:00Z',
        end: '2026-07-14T12:00:00Z',
        description: '',
    },
];

function mountModal() {
    return shallowMount(TimeEntrySuggestionsModal, {
        props: {
            show: true,
            date: '2026-07-14',
            suggestions,
            projects: [],
            tasks: [],
            clients: [],
            tags: [],
            createTag: vi.fn(),
            createProject: vi.fn(),
            createClient: vi.fn(),
            currency: 'EUR',
            enableEstimatedTime: false,
            organizationBillableRate: null,
            canCreateProject: false,
        },
        global: {
            stubs: {
                DialogModal: {
                    template:
                        '<div><slot name="title" /><slot name="content" /><slot name="footer" /></div>',
                },
                SecondaryButton: { template: '<button><slot /></button>' },
            },
        },
    });
}

describe('TimeEntrySuggestionsModal', () => {
    it('only lets the selected suggestion be edited', async () => {
        const wrapper = mountModal();
        expect(wrapper.findAll('[data-testid="suggestions_modal_description"]')).toHaveLength(1);
        expect(wrapper.find('[data-testid="suggestions_modal_description_text"]').text()).toBe(
            'No description'
        );

        await wrapper.findAll('[data-testid="suggestions_modal_item"]')[1]!.trigger('click');
        const input = wrapper.find<HTMLInputElement>(
            '[data-testid="suggestions_modal_description"]'
        );
        expect(input.element.value).toBe('');
    });

    it('adds the suggestion with its edited description', async () => {
        const wrapper = mountModal();
        const input = wrapper.find('[data-testid="suggestions_modal_description"]');
        await input.setValue('Quarterly report');
        await input.trigger('blur');
        await wrapper.find('[data-testid="suggestions_modal_accept"]').trigger('click');

        expect(wrapper.emitted('accept')?.[0]?.[0]).toMatchObject({
            id: 's-1',
            description: 'Quarterly report',
        });
    });

    it('selects the next suggestion after dismissing the selected one', async () => {
        const wrapper = mountModal();
        await wrapper.find('[data-testid="suggestions_modal_dismiss"]').trigger('click');
        expect(wrapper.emitted('dismiss')?.[0]?.[0]).toMatchObject({ id: 's-1' });

        await wrapper.setProps({ suggestions: suggestions.slice(1) });
        await nextTick();
        const items = wrapper.findAll('[data-testid="suggestions_modal_item"]');
        expect(items).toHaveLength(1);
        expect(items[0]!.find('[data-testid="suggestions_modal_description"]').exists()).toBe(true);
    });

    it('selects the next suggestion when the selected one is added from the calendar', async () => {
        const wrapper = mountModal();
        // The calendar's buttons emit directly; the list only sees the suggestion go away
        await wrapper.setProps({ suggestions: suggestions.slice(1) });
        await nextTick();
        expect(
            wrapper
                .find('[data-suggestion-id="s-2"]')
                .find('[data-testid="suggestions_modal_description"]')
                .exists()
        ).toBe(true);
    });
});
