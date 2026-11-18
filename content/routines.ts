// Pre-reviewed routines for when the AI is unavailable (KAN-41). They only list library ids,
// so every exercise still needs approval and still passes the user's restrictions.
export const ROUTINES = [
  {
    id: "gentle-full-body",
    name: "Gentle full-body routine",
    exerciseIds: ["seated-march", "arm-circles", "seated-trunk-rotation", "ankle-alphabet", "seated-figure-four-stretch", "chin-tucks", "march-in-place", "standing-hip-circles"],
  },
  {
    id: "stiff-back-and-hips",
    name: "Stiff back and hips routine",
    exerciseIds: ["standing-hip-circles", "cat-cow", "pelvic-tilt", "knee-to-chest", "seated-trunk-rotation", "seated-figure-four-stretch", "lying-hamstring-stretch"],
  },
  {
    id: "upper-body-and-neck",
    name: "Upper body and neck routine",
    exerciseIds: ["arm-circles", "neck-side-stretch", "chin-tucks", "wall-shoulder-squeeze", "doorway-chest-stretch", "wall-angels"],
  },
] as const;

export type RoutineId = (typeof ROUTINES)[number]["id"];
