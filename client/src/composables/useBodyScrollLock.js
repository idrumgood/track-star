import { watch, onUnmounted } from 'vue';

let activeLocks = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
let savedBodyOverscroll = '';

const lock = () => {
    if (typeof document === 'undefined') return;
    if (activeLocks === 0) {
        savedBodyOverflow = document.body.style.overflow;
        savedHtmlOverflow = document.documentElement.style.overflow;
        savedBodyOverscroll = document.body.style.overscrollBehavior;

        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        document.body.style.overscrollBehavior = 'none';
    }
    activeLocks++;
};

const unlock = () => {
    if (typeof document === 'undefined' || activeLocks === 0) return;
    activeLocks--;
    if (activeLocks === 0) {
        document.documentElement.style.overflow = savedHtmlOverflow;
        document.body.style.overflow = savedBodyOverflow;
        document.body.style.overscrollBehavior = savedBodyOverscroll;
    }
};

/**
 * Locks background page scrolling while a modal/drawer is open,
 * preventing mobile touch scroll chaining to the page behind.
 */
export const useBodyScrollLock = (isOpenGetter) => {
    let currentlyLocked = false;

    const sync = (open) => {
        if (open && !currentlyLocked) {
            lock();
            currentlyLocked = true;
        } else if (!open && currentlyLocked) {
            unlock();
            currentlyLocked = false;
        }
    };

    watch(isOpenGetter, sync, { immediate: true });

    onUnmounted(() => {
        if (currentlyLocked) {
            unlock();
            currentlyLocked = false;
        }
    });
};
