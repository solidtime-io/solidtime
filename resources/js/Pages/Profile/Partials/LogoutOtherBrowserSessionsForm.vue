<script setup lang="ts">
import { ref } from 'vue';
import { useForm } from '@inertiajs/vue3';
import ActionMessage from '@/Components/ActionMessage.vue';
import ActionSection from '@/Components/ActionSection.vue';
import DialogModal from '@/packages/ui/src/DialogModal.vue';
import { FieldError } from '@/packages/ui/src/field';
import IdentityConfirmationInput from '@/Components/Common/IdentityConfirmation/IdentityConfirmationInput.vue';
import PrimaryButton from '@/packages/ui/src/Buttons/PrimaryButton.vue';
import SecondaryButton from '@/packages/ui/src/Buttons/SecondaryButton.vue';
import type { AppSession, Session } from '@/types/jetstream';

const props = defineProps<{
    sessions: Session[];
    confirmsWithPassword: boolean;
    appSessions: AppSession[];
}>();

const confirmingLogout = ref(false);
const confirmationInput = ref<InstanceType<typeof IdentityConfirmationInput> | null>(null);

const form = useForm({
    password: '',
});

const confirmLogout = () => {
    confirmingLogout.value = true;
    setTimeout(() => confirmationInput.value?.focus(), 250);
};

const logoutOtherBrowserSessions = () => {
    if (form.processing) return;
    // Users without a password log out other sessions without confirming, see OtherBrowserSessionsController.
    form.transform(() => (props.confirmsWithPassword ? { password: form.password } : {})).delete(
        route('other-browser-sessions.destroy'),
        {
            preserveScroll: true,
            onSuccess: () => closeModal(),
            onError: () => confirmationInput.value?.focus(),
            onFinish: () => form.reset(),
        }
    );
};

const closeModal = () => {
    confirmingLogout.value = false;
    form.reset();
    form.clearErrors();
};
</script>

<template>
    <ActionSection>
        <template #title> Sessions </template>

        <template #description>
            Manage and log out your active sessions on other browsers, devices and apps.
        </template>

        <template #content>
            <div class="max-w-xl text-sm text-text-secondary">
                If necessary, you may log out of all of your other browser sessions and apps across
                all of your devices. Some of your recent sessions are listed below; however, this
                list may not be exhaustive.
                <template v-if="confirmsWithPassword">
                    If you feel your account has been compromised, you should also update your
                    password.
                </template>
            </div>

            <!-- Other Browser Sessions -->
            <div v-if="sessions.length > 0" class="mt-5 space-y-6">
                <div v-for="(session, i) in sessions" :key="i" class="flex items-center">
                    <div>
                        <svg
                            v-if="session.agent.is_desktop"
                            class="w-8 h-8 text-text-primary"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke-width="1.5"
                            stroke="currentColor">
                            <path
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25" />
                        </svg>

                        <svg
                            v-else
                            class="w-8 h-8 text-gray-500"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke-width="1.5"
                            stroke="currentColor">
                            <path
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
                        </svg>
                    </div>

                    <div class="ms-3">
                        <div class="text-sm text-text-primary font-medium">
                            {{ session.agent.platform ? session.agent.platform : 'Unknown' }}
                            -
                            {{ session.agent.browser ? session.agent.browser : 'Unknown' }}
                        </div>

                        <div>
                            <div class="text-xs text-text-secondary">
                                {{ session.ip_address }},

                                <span
                                    v-if="session.is_current_device"
                                    class="text-green-500 font-semibold"
                                    >This device</span
                                >
                                <span v-else>Last active {{ session.last_active }}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Apps (e.g. desktop app) logged in via OAuth -->
            <div v-if="appSessions.length > 0" class="mt-6 space-y-6">
                <div
                    v-for="appSession in appSessions"
                    :key="appSession.id"
                    class="flex items-center">
                    <div>
                        <svg
                            class="w-8 h-8 text-text-primary"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke-width="1.5"
                            stroke="currentColor">
                            <path
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                d="M3 8.25V18a2.25 2.25 0 002.25 2.25h13.5A2.25 2.25 0 0021 18V8.25m-18 0V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6v2.25m-18 0h18M5.25 6h.008v.008H5.25V6zM7.5 6h.008v.008H7.5V6zm2.25 0h.008v.008H9.75V6z" />
                        </svg>
                    </div>

                    <div class="ms-3">
                        <div class="text-sm text-text-primary font-medium">
                            {{ appSession.name }}
                        </div>

                        <div class="text-xs text-text-secondary">
                            Signed in {{ appSession.last_active }}
                        </div>
                    </div>
                </div>
            </div>

            <div class="flex items-center mt-5">
                <PrimaryButton @click="confirmLogout"> Log Out Other Sessions </PrimaryButton>

                <ActionMessage :on="form.recentlySuccessful" class="ms-3"> Done. </ActionMessage>
            </div>

            <!-- Log Out Other Devices Confirmation Modal -->
            <DialogModal :show="confirmingLogout" @close="closeModal">
                <template #title> Log Out Other Sessions </template>

                <template #content>
                    Log out of your other browser sessions and apps across all of your devices.
                    <template v-if="confirmsWithPassword"
                        >Please enter your password to confirm.</template
                    >

                    <IdentityConfirmationInput
                        v-if="confirmsWithPassword"
                        ref="confirmationInput"
                        v-model:password="form.password"
                        :confirms-with-password="confirmsWithPassword"
                        :error="form.errors.password ?? ''"
                        @submit="logoutOtherBrowserSessions" />
                    <FieldError v-else-if="form.errors.password" class="mt-4">{{
                        form.errors.password
                    }}</FieldError>
                </template>

                <template #footer>
                    <SecondaryButton @click="closeModal"> Cancel </SecondaryButton>

                    <PrimaryButton
                        class="ms-3"
                        :class="{ 'opacity-25': form.processing }"
                        :disabled="form.processing"
                        @click="logoutOtherBrowserSessions">
                        Log Out Other Sessions
                    </PrimaryButton>
                </template>
            </DialogModal>
        </template>
    </ActionSection>
</template>
