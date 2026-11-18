import type { MovementTag } from "../src/lib/safety/tags";
import { MORE_EXERCISES } from "./exercises-more";

// The Sprint 1 library. Entries are seeded as pending and reach users only after a
// reviewer approves them. Changing an entry raises its version and sends it back for review.
export type ExerciseSeed = {
  id: string;
  name: string;
  category: "warmup" | "mobility" | "strength" | "cardio";
  body_areas: string[];
  movement_tags: MovementTag[];
  contraindications: string[];
  equipment: string[];
  minutes: number;
  dose: string;
  steps: string[];
  easier: string;
  stop_when: string;
  low_intensity: boolean;
  // 1 is gentlest. Users only get entries at or below their progression level.
  level: 1 | 2 | 3;
};

const SPRINT_1_EXERCISES: ExerciseSeed[] = [
  {
    id: "march-in-place",
    name: "March in place",
    category: "warmup",
    body_areas: ["full body", "hips", "legs"],
    movement_tags: ["weight_bearing_lower", "single_leg"],
    contraindications: ["No weight allowed on a leg", "Balance problems without support nearby"],
    equipment: [],
    minutes: 2,
    dose: "2 minutes at an easy pace",
    steps: [
      "Stand tall near a wall or chair.",
      "Lift one knee to a height that feels easy.",
      "Lower it and lift the other knee.",
      "Keep a steady pace and breathe.",
    ],
    easier: "Sit in a chair and march your feet.",
    stop_when: "Stop if you feel dizzy, short of breath or have new pain.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "standing-hip-circles",
    name: "Standing hip circles",
    category: "mobility",
    body_areas: ["hips", "low back"],
    movement_tags: ["hip_rotation", "weight_bearing_lower"],
    contraindications: ["Told to avoid turning the hip", "Recent hip replacement"],
    equipment: [],
    minutes: 3,
    dose: "10 slow circles each way",
    steps: [
      "Stand with your feet about as wide as your hips.",
      "Place your hands on your hips.",
      "Move your hips in a slow circle.",
      "Do 10 circles, then switch direction.",
    ],
    easier: "Make the circles smaller and hold a chair.",
    stop_when: "Stop if you feel sharp pain in your hip or back.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "half-kneeling-hip-flexor-stretch",
    name: "Half-kneeling hip flexor stretch",
    category: "mobility",
    body_areas: ["hips", "thighs"],
    movement_tags: ["kneeling", "hip_extension", "floor_work"],
    contraindications: ["Knee pain when kneeling", "Told to avoid moving the leg behind the body"],
    equipment: [],
    minutes: 4,
    dose: "Hold 30 seconds, 2 times on each side",
    steps: [
      "Kneel on one knee on a soft surface.",
      "Place your other foot flat in front of you.",
      "Stand tall and gently move your hips forward.",
      "Hold when you feel a stretch at the front of your hip.",
      "Switch sides.",
    ],
    easier: "Stand and take a short step back with one leg, then bend your front knee a little.",
    stop_when: "Stop if you feel pain in your knee, back or the front of your hip joint.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "seated-figure-four-stretch",
    name: "Seated figure-four stretch",
    category: "mobility",
    body_areas: ["hips", "glutes"],
    movement_tags: ["hip_rotation", "hip_deep_flexion"],
    contraindications: ["Told to avoid crossing the legs", "Recent hip replacement"],
    equipment: ["chair"],
    minutes: 3,
    dose: "Hold 30 seconds, 2 times on each side",
    steps: [
      "Sit near the front of a sturdy chair.",
      "Rest one ankle on the opposite knee.",
      "Sit tall and lean forward a little from your hips.",
      "Hold when you feel a stretch in your seat.",
      "Switch sides.",
    ],
    easier: "Do not lean forward. Just rest your ankle on your knee.",
    stop_when: "Stop if you feel pain in your knee or groin, or pain that runs down your leg.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "glute-bridge",
    name: "Glute bridge",
    category: "strength",
    body_areas: ["hips", "glutes", "low back"],
    movement_tags: ["lying_on_back", "floor_work", "hip_extension"],
    contraindications: ["Told not to lie flat on your back", "Back pain that gets worse with arching"],
    equipment: [],
    minutes: 3,
    dose: "2 sets of 8",
    steps: [
      "Lie on your back with your knees bent and feet flat.",
      "Squeeze your seat muscles.",
      "Lift your hips until your body makes a straight line.",
      "Lower slowly and repeat.",
    ],
    easier: "Lift your hips only a few inches off the floor.",
    stop_when: "Stop if you feel pain in your back or knee.",
    low_intensity: false,
    level: 2,
  },
  {
    id: "cat-cow",
    name: "Cat-cow",
    category: "mobility",
    body_areas: ["low back", "upper back"],
    movement_tags: ["spine_flexion", "spine_extension", "kneeling", "wrist_loading", "floor_work"],
    contraindications: ["Told to avoid bending or arching the back", "Wrist or knee pain on the floor"],
    equipment: [],
    minutes: 2,
    dose: "8 slow rounds",
    steps: [
      "Get on your hands and knees.",
      "Breathe in and let your belly drop a little.",
      "Breathe out and round your back up.",
      "Move slowly between the two positions.",
    ],
    easier: "Sit in a chair with your hands on your knees and do the same movement.",
    stop_when: "Stop if you feel sharp pain in your back or pain that runs down your leg.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "seated-trunk-rotation",
    name: "Seated trunk rotation",
    category: "mobility",
    body_areas: ["upper back", "low back"],
    movement_tags: ["spine_rotation"],
    contraindications: ["Told to avoid twisting the spine", "Recent back surgery"],
    equipment: ["chair"],
    minutes: 2,
    dose: "5 slow turns to each side",
    steps: [
      "Sit tall in a chair with your feet flat.",
      "Cross your arms over your chest.",
      "Turn your upper body slowly to one side.",
      "Come back to the middle and turn to the other side.",
    ],
    easier: "Make each turn smaller and keep your eyes on the floor ahead.",
    stop_when: "Stop if you feel sharp pain in your back or feel dizzy.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "standing-calf-stretch",
    name: "Standing calf stretch",
    category: "mobility",
    body_areas: ["calves", "ankles", "legs"],
    movement_tags: ["ankle_loading", "weight_bearing_lower"],
    contraindications: ["Achilles or ankle injury", "A swollen, warm or painful calf"],
    equipment: ["wall"],
    minutes: 2,
    dose: "Hold 30 seconds on each side",
    steps: [
      "Face a wall and place your hands on it.",
      "Step one foot back and keep that heel down.",
      "Bend your front knee until you feel a stretch in your back calf.",
      "Hold, then switch sides.",
    ],
    easier: "Take a shorter step back.",
    stop_when: "Stop if you feel sharp pain in your calf, heel or ankle.",
    low_intensity: true,
    level: 1,
  },
  {
    id: "sit-to-stand",
    name: "Sit to stand",
    category: "strength",
    body_areas: ["legs", "hips", "knees"],
    movement_tags: ["deep_knee_bend", "knee_loading", "weight_bearing_lower"],
    contraindications: ["Told to limit how far the knee bends", "No weight allowed on a leg"],
    equipment: ["chair"],
    minutes: 3,
    dose: "2 sets of 8",
    steps: [
      "Sit near the front of a sturdy chair.",
      "Place your feet flat and about as wide as your hips.",
      "Lean forward a little and stand up.",
      "Sit back down slowly and with control.",
    ],
    easier: "Use a higher seat, or push up with your hands.",
    stop_when: "Stop if you feel knee pain, hip pain or dizziness.",
    low_intensity: false,
    level: 2,
  },
  {
    id: "wall-shoulder-squeeze",
    name: "Wall shoulder blade squeeze",
    category: "mobility",
    body_areas: ["shoulders", "upper back"],
    movement_tags: ["weight_bearing_lower"],
    contraindications: ["Told to rest the shoulder", "Recent shoulder surgery"],
    equipment: ["wall"],
    minutes: 2,
    dose: "2 sets of 10",
    steps: [
      "Stand with your back against a wall.",
      "Let your arms hang at your sides.",
      "Gently squeeze your shoulder blades together.",
      "Hold for 3 seconds and relax.",
    ],
    easier: "Do this while sitting in a chair.",
    stop_when: "Stop if you feel sharp pain in your shoulder or neck.",
    low_intensity: true,
    level: 1,
  },
];

export const EXERCISES: ExerciseSeed[] = [...SPRINT_1_EXERCISES, ...MORE_EXERCISES];
