/** When the settings leave no room for a snowman. */
import { SETTING_HELP, type Settings } from 'powder-snow/settings';

const USUAL_BALLS = 3; // in a snowman, where the stack may be that tall

/** Why a snowman cannot be added, in words for the visitor, or null when it can. */
export function snowmanProblem({ maxStack, maxBalls, stickiness }: Settings): string | null {
  if (maxStack < 2) return `For a snowman, set "${SETTING_HELP.maxStack.label}" to 2 or more.`;
  if (stickiness <= 0) return `Nothing sticks together here. For a snowman, raise "${SETTING_HELP.stickiness.label}".`;
  const balls = Math.min(USUAL_BALLS, maxStack);
  if (maxBalls < balls) return `For a snowman, set "${SETTING_HELP.maxBalls.label}" to ${balls} or more.`;
  return null;
}
