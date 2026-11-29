/**
 * Host half of dsh-peak-clock.
 *
 * Deliberately inert: both display styles and the details settings panel run in
 * the Client module and need no Host service. The entry exists so the bundle has
 * a mountable row and a place to grow a Host half later.
 */
export function apply(): void {}
