// The fixed vocabulary that links clinician restrictions to library exercises.
// A restriction blocks a tag; any exercise carrying that tag is then off limits.
export const MOVEMENT_TAGS = {
  deep_knee_bend: "Bending the knee deeply",
  kneeling: "Kneeling",
  knee_loading: "Putting load through the knee",
  hip_deep_flexion: "Bringing the knee close to the chest",
  hip_rotation: "Turning the hip in or out",
  hip_extension: "Moving the leg behind the body",
  spine_flexion: "Rounding the back",
  spine_extension: "Arching the back",
  spine_rotation: "Twisting the spine",
  overhead_arm: "Raising the arm overhead",
  shoulder_loading: "Putting load through the shoulder",
  wrist_loading: "Putting weight on the hands",
  ankle_loading: "Stretching or loading the ankle",
  weight_bearing_lower: "Standing or putting weight on the legs",
  single_leg: "Balancing on one leg",
  impact: "Jumping, running or other impact",
  lying_on_back: "Lying flat on the back",
  floor_work: "Getting down to the floor",
} as const;

export type MovementTag = keyof typeof MOVEMENT_TAGS;

export const MOVEMENT_TAG_IDS = Object.keys(MOVEMENT_TAGS) as [MovementTag, ...MovementTag[]];

export function isMovementTag(value: string): value is MovementTag {
  return value in MOVEMENT_TAGS;
}
