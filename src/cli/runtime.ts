import type { CheckInput } from '../core/capture.js';
import { readConfig, type Config } from '../core/config.js';
import type { DraftCache } from '../core/drafts.js';
import { checkDraft, Lore, withStore } from '../core/lore.js';
import { builtinProfiles } from '../core/profile.js';
import { SQLiteStore } from '../store/sqlite.js';

export function runtime(home: string, config?: Config) {
  const open = () => new SQLiteStore(home);
  const run = <T>(work: (lore: Lore) => T) => withStore(open, store => work(new Lore(store, home, config ?? readConfig(home))));
  const check = (arg: CheckInput, drafts?: DraftCache) => 'project' in arg ? run(lore => lore.check(arg, drafts))
    : !arg.profile || builtinProfiles.includes(arg.profile) ? checkDraft(arg) : withStore(open, store => checkDraft(arg, store));
  return { open, run, check };
}
