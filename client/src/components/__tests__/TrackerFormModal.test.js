import { mount } from '@vue/test-utils';
import { describe, it, expect, afterEach } from 'vitest';
import TrackerFormModal from '../TrackerFormModal.vue';
import { TRACKER_TEMPLATES } from '../../utils/trackerTemplates';

describe('TrackerFormModal.vue', () => {
    let wrapper;

    afterEach(() => {
        if (wrapper) wrapper.unmount();
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
    });

    it('locks background body scroll while open and restores it on close/unmount', async () => {
        wrapper = mount(TrackerFormModal, {
            props: { isOpen: true }
        });

        expect(document.body.style.overflow).toBe('hidden');
        expect(document.documentElement.style.overflow).toBe('hidden');

        await wrapper.setProps({ isOpen: false });
        expect(document.body.style.overflow).toBe('');
        expect(document.documentElement.style.overflow).toBe('');
    });

    it('connects newly added activity suggestions directly to Default Weekly Schedule quick-picks', async () => {
        const workoutsTpl = TRACKER_TEMPLATES.find(t => t.id === 'workouts');
        wrapper = mount(TrackerFormModal, {
            props: { isOpen: true, initialTemplate: workoutsTpl }
        });

        // Add a brand new activity suggestion
        const addInput = wrapper.find('.add-row input');
        await addInput.setValue('Pilates');
        await wrapper.find('.add-row button').trigger('click');

        // Focus Monday's default schedule input
        const mondayInput = wrapper.findAll('.activity-day-input')[0];
        await mondayInput.trigger('focus');

        const options = wrapper.findAll('.plan-suggestion-option');
        const pilatesBtn = options.find(b => b.text() === 'Pilates');
        expect(pilatesBtn).toBeTruthy();

        // Tap/pointerdown the suggestion to populate Monday's default schedule
        await pilatesBtn.trigger('pointerdown');
        expect(mondayInput.element.value).toBe('Pilates');
    });

    it('auto-syncs custom activities typed in the default weekly schedule into suggestions on save', async () => {
        const workoutsTpl = TRACKER_TEMPLATES.find(t => t.id === 'workouts');
        wrapper = mount(TrackerFormModal, {
            props: { isOpen: true, initialTemplate: workoutsTpl }
        });

        const mondayInput = wrapper.findAll('.activity-day-input')[0];
        await mondayInput.setValue('Rowing');

        await wrapper.find('form').trigger('submit.prevent');

        const emitted = wrapper.emitted('save');
        expect(emitted).toBeTruthy();
        expect(emitted[0][0].suggestions).toContain('Rowing');
    });
});
