import { onBeforeUnmount, onMounted, type Ref } from "vue";

/**
 * 弹窗无障碍统一处理：Esc 关闭 + 焦点锁在弹窗内 + 关闭后归还焦点。
 * 用法：在弹窗 setup 中调用 useDialogA11y(modalRef, onClose)。
 * 模板配合：<div class="mask"><div class="modal" role="dialog" aria-modal="true" :aria-labelledby="titleId">。
 */
export function useDialogA11y(modal: Ref<HTMLElement | null>, onClose: () => void) {
  const previous = document.activeElement as HTMLElement | null;

  function focusFirst() {
    const el = modal.value;
    if (!el) return;
    const target = el.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    (target ?? el).focus();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !modal.value) return;
    const nodes = Array.from(
      modal.value.querySelectorAll<HTMLElement>
      ('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((n) => n.offsetParent !== null);
    if (!nodes.length) {
      e.preventDefault();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !modal.value.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !modal.value?.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  onMounted(() => {
    focusFirst();
    document.addEventListener("keydown", onKeydown);
  });
  onBeforeUnmount(() => {
    document.removeEventListener("keydown", onKeydown);
    previous?.focus?.();
  });
}