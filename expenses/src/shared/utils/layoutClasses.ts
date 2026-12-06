/**
 * Tailwind class strings for layout and shared UI – fără CSS custom.
 */
/** Clase Tailwind pentru containerul de pagină (înlocuie .page-container) */
export const PAGE_CONTAINER_CLASS =
  'h-full w-full max-w-full overflow-x-hidden overflow-y-auto relative box-border ' +
  'bg-[var(--color-app-bg)] pt-0 px-4 ' +
  // Increased bottom padding to clear FABs + bottom nav
  'pb-[calc(180px+env(safe-area-inset-bottom,0))] ' +
  'md:px-6 md:pb-[calc(160px+env(safe-area-inset-bottom,0))] ' +
  'lg:px-8 lg:pb-[calc(140px+env(safe-area-inset-bottom,0))] ' +
  // Desktop: wider layout, reduced padding since less content covered
  'min-[1280px]:max-w-[1400px] min-[1280px]:mx-auto min-[1280px]:text-[15px] min-[1280px]:pb-[calc(120px+env(safe-area-inset-bottom,0))] ' +
  'min-[1600px]:max-w-[1600px] ' +
  '[&_*]:box-border overflow-touch';

/** Buton primar submit (înlocuie .btn-submit) – folosit în formulare și drawer footer */
export const BTN_SUBMIT_CLASS =
  'inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-0 px-4 py-3 text-base font-semibold ' +
  'text-[var(--color-btn-on-accent)] bg-gradient-to-br from-[var(--color-app-accent)] to-[var(--color-app-accent-hover)] ' +
  'shadow-[0_2px_8px_var(--color-app-accent-shadow),0_0_20px_var(--color-app-glow)] ' +
  '[&_svg]:size-5 [&_svg]:shrink-0 ' +
  'hover:opacity-90 disabled:opacity-70 disabled:cursor-not-allowed';

/**
 * Styles for `.form-group` / `.form-input` / `.form-textarea`.
 * Used by VaulDrawer body and any in-page form surface that renders FormField.
 */
export const FORM_SURFACE_CLASS =
  '[&_.form-group]:mb-4 [&_.form-group]:flex [&_.form-group]:flex-col [&_.form-group]:gap-2 ' +
  '[&_.form-group_label]:relative [&_.form-group_label]:pl-3 [&_.form-group_label]:text-sm [&_.form-group_label]:font-semibold [&_.form-group_label]:text-app-secondary ' +
  "[&_.form-group.required_label]:before:absolute [&_.form-group.required_label]:before:left-0 [&_.form-group.required_label]:before:top-1/2 [&_.form-group.required_label]:before:-translate-y-1/2 [&_.form-group.required_label]:before:content-['*'] [&_.form-group.required_label]:before:font-bold [&_.form-group.required_label]:before:text-[0.9rem] [&_.form-group.required_label]:before:text-[var(--color-error)] " +
  '[&_.form-input]:min-h-12 [&_.form-input]:w-full [&_.form-input]:rounded-lg [&_.form-input]:border [&_.form-input]:border-[var(--color-input-border)] [&_.form-input]:bg-[var(--color-input-bg)] [&_.form-input]:px-3 [&_.form-input]:py-3 [&_.form-input]:text-base [&_.form-input]:text-app-primary [&_.form-input]:outline-none ' +
  '[&_.form-input:focus-visible]:border-[var(--color-app-accent)] [&_.form-input:focus-visible]:shadow-[0_0_0_2px_var(--color-app-accent)] ' +
  '[&_.form-textarea]:min-h-[90px] [&_.form-textarea]:w-full [&_.form-textarea]:rounded-lg [&_.form-textarea]:border [&_.form-textarea]:border-[var(--color-input-border)] [&_.form-textarea]:bg-[var(--color-input-bg)] [&_.form-textarea]:px-3 [&_.form-textarea]:py-3 [&_.form-textarea]:text-base [&_.form-textarea]:text-app-primary [&_.form-textarea]:outline-none ' +
  '[&_.form-textarea:focus-visible]:border-[var(--color-app-accent)] [&_.form-textarea:focus-visible]:shadow-[0_0_0_2px_var(--color-app-accent)]';
/** Floating Action Button (înlocuie .fab) – Charts, Income, Loans, Loan detail, NewHome */
export const FAB_CLASS =
  'fixed z-[1000] flex cursor-pointer select-none items-center justify-center border-0 rounded-full ' +
  'bg-gradient-to-br from-[var(--color-app-accent)] to-[var(--color-app-accent-hover)] text-[var(--color-btn-on-accent)] ' +
  'shadow-[0_4px_16px_var(--color-app-accent-shadow),0_0_32px_var(--color-app-glow)] ' +
  'transition-all duration-300 touch-manipulation [-webkit-tap-highlight-color:transparent] ' +
  'bottom-[calc(100px+env(safe-area-inset-bottom))] right-5 w-14 h-14 ' +
  'hover:-translate-y-0.5 hover:scale-105 hover:shadow-[0_6px_24px_var(--color-app-accent-shadow),0_0_40px_var(--color-app-glow)] ' +
  'active:translate-y-0 active:scale-[0.98] active:shadow-[0_2px_8px_var(--color-app-accent-shadow)] ' +
  '[&_svg]:w-6 [&_svg]:h-6 [&_svg]:pointer-events-none ' +
  // Desktop: keep FAB inside centered page width (1100px)
  "min-[1024px]:right-[calc(50%-550px+1rem)] " +
  'md:bottom-[90px] md:right-4 md:w-[52px] md:h-[52px] md:[&_svg]:w-[22px] md:[&_svg]:h-[22px] ' +
  'max-[480px]:bottom-[calc(80px+env(safe-area-inset-bottom))] max-[480px]:right-3 max-[480px]:w-12 max-[480px]:h-12 max-[480px]:[&_svg]:w-5 max-[480px]:[&_svg]:h-5';
