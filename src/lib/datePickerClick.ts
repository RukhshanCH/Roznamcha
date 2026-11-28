// Make every date field open its calendar picker when clicked anywhere —
// not only on the browser's small native calendar indicator.
//
// One delegated listener covers all date inputs, including the
// .date-picker-btn wrappers (custom icon + input) used on the Roznamcha,
// Expenses and Payments pages: clicking the wrapper's icon/label opens the
// input inside it, and clicking a <label for="…"> that points at a date
// input opens that input.
let installed = false;
let lastOpenedInput: HTMLInputElement | null = null;
let lastOpenedAt = 0;

function openPicker(input: HTMLInputElement) {
  if (input.disabled || input.readOnly) return;
  // A click on a <label> also fires a synthetic click on its input, and a
  // click inside .date-picker-btn can match both rules below — never open
  // the same picker twice for one user click.
  const now = Date.now();
  if (lastOpenedInput === input && now - lastOpenedAt < 100) return;
  lastOpenedInput = input;
  lastOpenedAt = now;
  try {
    input.showPicker?.();
  } catch {
    // showPicker() throws in older browsers / without user activation;
    // the click itself still focuses the field, which is the old behaviour.
  }
}

export function installDatePickerClick(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const directInput = target.closest?.('input[type="date"]');
    if (directInput instanceof HTMLInputElement) {
      openPicker(directInput);
      return;
    }

    const wrapper = target.closest?.('.date-picker-btn');
    if (wrapper) {
      const input = wrapper.querySelector('input[type="date"]');
      if (input instanceof HTMLInputElement) openPicker(input);
      return;
    }

    const label = target.closest?.('label[for]');
    if (label instanceof HTMLLabelElement) {
      const input = document.getElementById(label.htmlFor);
      if (input instanceof HTMLInputElement && input.type === 'date') {
        openPicker(input);
      }
    }
  });
}
