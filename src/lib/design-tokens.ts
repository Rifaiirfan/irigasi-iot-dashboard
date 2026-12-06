export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const MOTION_DURATION = {
  micro: 0.14,      // 120-180 ms untuk interaksi kecil (hover/press)
  transition: 0.24, // 200-300 ms untuk perpindahan halaman & status
  count: 0.48,      // 400-600 ms untuk angka count-up
  chart: 0.55,      // animasi garis grafik
} as const;

export const MOTION_STAGGER = {
  step: 0.05,       // jeda 40-60 ms antar kartu saat muat pertama
  maxDelay: 0.35,   // total maksimal <= 400 ms
} as const;

export const REDUCED_TRANSITION = {
  duration: 0.15,
  ease: "linear" as const,
};
