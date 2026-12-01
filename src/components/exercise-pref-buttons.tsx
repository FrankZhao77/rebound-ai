import { setExercisePref } from "@/app/actions/preferences";
import { SubmitButton } from "./submit-button";

// Favorite and hide controls for one library exercise (KAN-51). Each press saves straight away.
export function ExercisePrefButtons({ exerciseId, name, pref, sessionId }: {
  exerciseId: string;
  name: string;
  pref: "favorite" | "hidden" | null;
  sessionId?: string;
}) {
  const button = (value: string, label: string, ariaLabel: string) => (
    <form action={setExercisePref}>
      <input type="hidden" name="exercise_id" value={exerciseId} />
      <input type="hidden" name="pref" value={value} />
      {sessionId && <input type="hidden" name="session_id" value={sessionId} />}
      <SubmitButton variant="secondary" className="w-full" pendingLabel="Saving…">
        <span aria-label={ariaLabel}>{label}</span>
      </SubmitButton>
    </form>
  );

  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="exercise-prefs">
      {pref === "favorite" && <p className="mb-2 text-sm font-medium text-brand-dark">★ A favorite. It comes up more often when it fits.</p>}
      {pref === "hidden" && <p className="mb-2 text-sm font-medium text-muted">Hidden from future sessions.</p>}
      <div className="grid grid-cols-2 gap-2">
        {pref === "favorite"
          ? button("none", "Unfavorite", `Remove ${name} from favorites`)
          : button("favorite", "☆ Favorite", `Favorite ${name}`)}
        {pref === "hidden"
          ? button("none", "Unhide", `Unhide ${name}`)
          : button("hidden", "Hide", `Hide ${name} from future sessions`)}
      </div>
    </div>
  );
}
