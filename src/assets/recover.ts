import type { Game } from '../core/Game';
import { STAFF_IDS, staffModelPath } from '../staff/catalog';
import type { RecoveredAssets } from './AssetLoader';
import { MODELS, OBSTACLE_MODELS, TEXTURES, THEME_ASSETS, type ModelKey } from './manifest';

/**
 * Files that failed at boot arrived on a retry (`AssetLoader.retryFailed`): swap them in for the
 * placeholders already on screen. Everything built later finds them by itself.
 */
export function useRecovered(game: Game, got: RecoveredAssets): void {
  const { assets, arena, player, enemy, boss } = game;

  // Cover, ruins, sky and floor of every theme that uses one of them (a theme not used yet: nothing to do).
  const cover = Object.values(OBSTACLE_MODELS).some((m) => got.paths.has(m.path));
  for (const id of Object.keys(THEME_ASSETS) as (keyof typeof THEME_ASSETS)[]) {
    const t = THEME_ASSETS[id];
    const own = [t.floor, t.sky, t.stone, t.pillar.path, t.prop.path].some((p) => got.paths.has(p));
    if (own || cover || (id === 'moonlit' && got.paths.has(TEXTURES.floorNormal.path))) void arena.invalidateThemeAssets(id);
  }

  // Built once, with the arena.
  if (got.models.has('brazier')) arena.useBrazierModel();
  if (got.models.has('pillarDebris')) arena.useDebrisModel();
  if (got.models.has('lifePack')) game.lifePacks.useModel(assets);

  // The wizards still wearing a placeholder. A boss past stage 1 gets its model at the next stage.
  const enemyKey: ModelKey = boss ? boss.model : 'wizardRival';
  if (!player.visual.usesModel && got.models.has('wizardPlayer')) {
    player.visual.setAppearance(player.team, assets.instantiate('wizardPlayer'), MODELS.wizardPlayer);
  }
  if (!enemy.visual.usesModel && got.models.has(enemyKey) && (!boss || game.stages.stage === 0)) {
    enemy.visual.setAppearance(enemy.team, assets.instantiate(enemyKey), MODELS[enemyKey], boss ? boss.id : 'wizard');
  }

  for (const id of STAFF_IDS) {
    const path = staffModelPath(id);
    if (!got.paths.has(path)) continue;
    for (const w of [player, enemy]) if (w.staff?.id === id) w.visual.setStaff(w.staff, assets.instantiateProp(path));
  }
}
