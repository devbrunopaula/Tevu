'use client';

import Swal from 'sweetalert2';

export const AVATAR_UPLOAD_SUCCESS_MESSAGE = 'Profile photo uploaded';
export const AVATAR_UPLOAD_PROGRESS_MESSAGE = 'Uploading profile photo…';
export const AVATAR_UPLOAD_COMPLETE_HOLD_MS = 700;
export const AVATAR_UPLOAD_HALO_FADE_MS = 300;

const toastMixin = () =>
    Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        customClass: { container: 'toast' },
    });

export function showAvatarUploadProgressToast(): void {
    toastMixin().fire({
        title: AVATAR_UPLOAD_PROGRESS_MESSAGE,
        padding: '10px 20px',
        didOpen: (toast) => {
            toast.setAttribute('data-avatar-upload-toast', 'progress');
        },
    });
}

export function dismissAvatarUploadProgressToast(): void {
    Swal.close();
}

export function showAvatarUploadSuccessToast(): void {
    toastMixin().fire({
        icon: 'success',
        title: AVATAR_UPLOAD_SUCCESS_MESSAGE,
        padding: '10px 20px',
        timer: 3000,
        didOpen: (toast) => {
            toast.setAttribute('data-avatar-upload-toast', 'success');
        },
    });
}