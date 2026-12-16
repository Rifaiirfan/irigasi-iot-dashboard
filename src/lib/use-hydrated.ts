import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * Bernilai `false` saat SSR/hydration dan `true` setelah komponen ter-mount di
 * klien. Dipakai untuk menunda render konten yang bergantung pada browser
 * tanpa memanggil setState di dalam effect.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}
