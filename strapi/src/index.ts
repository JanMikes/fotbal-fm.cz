import type { Core } from '@strapi/strapi';
import { registerCacheMiddleware, connectCacheRedis } from './cache-invalidation';
import { DEEP_LINK_FIELD_HINTS, FOOTER_PARTNER_FIELD_HINTS, setFieldHints } from './admin-field-hints';
import { buildDeepLinkUrl, deepLinkBaseUrl, deepLinkBaseUrlProblem } from './lib/deep-link';

const CATEGORIES = [
  { name: 'Muži A', slug: 'muzi-a', sortOrder: 1 },
  { name: 'Muži B', slug: 'muzi-b', sortOrder: 2 },
  { name: 'Dorost U16', slug: 'dorost-u16', sortOrder: 3 },
  { name: 'Dorost U17', slug: 'dorost-u17', sortOrder: 4 },
  { name: 'Dorost U18', slug: 'dorost-u18', sortOrder: 5 },
  { name: 'Dorost U19', slug: 'dorost-u19', sortOrder: 6 },
  { name: 'Žáci U12', slug: 'zaci-u12', sortOrder: 7 },
  { name: 'Žáci U13', slug: 'zaci-u13', sortOrder: 8 },
  { name: 'Žáci U14', slug: 'zaci-u14', sortOrder: 9 },
  { name: 'Žáci U15', slug: 'zaci-u15', sortOrder: 10 },
  { name: 'Přípravka U8', slug: 'pripravka-u8', sortOrder: 11 },
  { name: 'Přípravka U9', slug: 'pripravka-u9', sortOrder: 12 },
  { name: 'Přípravka U10', slug: 'pripravka-u10', sortOrder: 13 },
  { name: 'Přípravka U11', slug: 'pripravka-u11', sortOrder: 14 },
  { name: 'Školička', slug: 'skolicka', sortOrder: 15 },
  { name: 'Ženy A', slug: 'zeny-a', sortOrder: 16 },
  { name: 'Žákyně Mladší', slug: 'zakyne-mladsi', sortOrder: 17 },
  { name: 'Žákyně Starší', slug: 'zakyne-starsi', sortOrder: 18 },
  { name: 'Žákyně Přípravka', slug: 'zakyne-pripravka', sortOrder: 19 },
];

async function seedCategories(strapi: Core.Strapi) {
  const existingCategories = await strapi.documents('api::category.category').findMany({
    limit: 1,
  });

  if (existingCategories.length > 0) {
    strapi.log.info('Categories already seeded, skipping...');
    return;
  }

  strapi.log.info('Seeding categories...');

  for (const category of CATEGORIES) {
    await strapi.documents('api::category.category').create({
      data: category,
    });
  }

  strapi.log.info(`Successfully seeded ${CATEGORIES.length} categories`);
}

async function setPlayerMainField(strapi: Core.Strapi) {
  // store.get/set prefix the key with `<type>_<name>_`, so pass them separately.
  const storeParams = { type: 'plugin', name: 'content_manager', key: 'configuration_content_types::api::player.player' };
  const config = await strapi.store.get(storeParams) as Record<string, unknown> | null;

  // Never write a partial config — the content manager creates the full one.
  if (!config || (config as any).settings?.mainField === 'displayName') return;

  const settings = (config as any).settings || {};
  const updated = {
    ...config,
    settings: { ...settings, mainField: 'displayName' },
  };

  await strapi.store.set({ ...storeParams, value: updated });
  strapi.log.info('Set Player mainField to displayName');
}

async function backfillPlayerDisplayNames(strapi: Core.Strapi) {
  const players = await strapi.db.query('api::player.player').findMany({
    where: { displayName: null },
    select: ['id', 'name', 'number'],
  });

  if (players.length === 0) return;

  strapi.log.info(`Backfilling displayName for ${players.length} players...`);

  for (const player of players) {
    const displayName = player.number ? `${player.name} (#${player.number})` : player.name;
    await strapi.db.query('api::player.player').update({
      where: { id: player.id },
      data: { displayName },
    });
  }

  strapi.log.info('Player displayName backfill complete');
}

// Admin label for the menu level field — only while it still has Strapi's default label.
async function setNavigationLevelLabel(strapi: Core.Strapi) {
  // store.get/set prefix the key with `<type>_<name>_`, so pass them separately.
  const storeParams = { type: 'plugin', name: 'content_manager', key: 'configuration_content_types::api::navigation.navigation' };
  const config = await strapi.store.get(storeParams) as any;
  const level = config?.metadatas?.level;
  if (!level || level.edit?.label !== 'level') return;

  await strapi.store.set({
    ...storeParams,
    value: {
      ...config,
      metadatas: {
        ...config.metadatas,
        level: {
          edit: { ...level.edit, label: 'Úroveň menu', description: 'Úroveň 1 = horní řádek, úroveň 2 = řádek pod ním' },
          list: { ...level.list, label: 'Úroveň' },
        },
      },
    },
  });
  strapi.log.info('Set menu level field labels');
}

// The header and footer icons were hard-coded before "Sociální sítě" existed: seed them once, so the
// site keeps them until someone edits the list. Never runs again once the document exists.
async function seedSocialNetworks(strapi: Core.Strapi) {
  const existing = await strapi.documents('api::social-network.social-network').findFirst();
  if (existing) return;

  await strapi.documents('api::social-network.social-network').create({
    data: {
      links: [
        { network: 'Facebook', url: 'https://www.facebook.com/fotbalfm' },
        { network: 'Instagram', url: 'https://www.instagram.com/fotbal_fm/' },
      ],
    },
  });
  strapi.log.info('Seeded social networks');
}

// Czech labels for the social link fields in the content manager (only while they are the defaults).
async function setSocialLinkLabels(strapi: Core.Strapi) {
  const storeParams = { type: 'plugin', name: 'content_manager', key: 'configuration_components::elements.social-link' };
  const config = await strapi.store.get(storeParams) as any;
  const { network, url } = config?.metadatas ?? {};
  if (!network || !url || network.edit?.label !== 'network') return;

  await strapi.store.set({
    ...storeParams,
    value: {
      ...config,
      metadatas: {
        ...config.metadatas,
        network: {
          edit: { ...network.edit, label: 'Ikona', description: 'Síť, jejíž ikona se zobrazí' },
          list: { ...network.list, label: 'Ikona' },
        },
        url: {
          edit: { ...url.edit, label: 'Odkaz', description: 'Celá adresa včetně https://', placeholder: 'https://' },
          list: { ...url.list, label: 'Odkaz' },
        },
      },
    },
  });
  strapi.log.info('Set social link field labels');
}

// The single type's own list field, labelled "links" by default.
async function setSocialNetworksLabel(strapi: Core.Strapi) {
  const storeParams = { type: 'plugin', name: 'content_manager', key: 'configuration_content_types::api::social-network.social-network' };
  const config = await strapi.store.get(storeParams) as any;
  const links = config?.metadatas?.links;
  if (!links || links.edit?.label !== 'links') return;

  await strapi.store.set({
    ...storeParams,
    value: {
      ...config,
      metadatas: {
        ...config.metadatas,
        links: {
          edit: { ...links.edit, label: 'Ikony v hlavičce a patičce', description: 'Nejvýše 5. Pořadí změníte přetažením.' },
          list: { ...links.list, label: 'Ikony' },
        },
      },
    },
  });
  strapi.log.info('Set social networks field label');
}

// Menu items created before the `level` field existed belong to the top row.
async function backfillNavigationLevel(strapi: Core.Strapi) {
  const result = await strapi.db.query('api::navigation.navigation').updateMany({
    where: { level: null },
    data: { level: 'Úroveň 1' },
  });
  if (result.count > 0) {
    strapi.log.info(`Backfilled level for ${result.count} menu items`);
  }
}

/**
 * Content-API permissions that must stay OFF no matter what is clicked in the admin.
 * users-permissions stores an enabled action as a row, so deleting the row disables it.
 * The remaining user actions (find/findOne/update/me) stay enabled for the backoffice
 * and are ownership-guarded in src/extensions/users-permissions/strapi-server.ts.
 */
const USER_PERMISSION_DENYLIST: Array<{ roleType: string; action: string; reason: string }> = [
  {
    roleType: 'public',
    action: 'plugin::users-permissions.user.create',
    reason: 'anyone could create accounts (with any role) bypassing registration',
  },
  {
    roleType: 'authenticated',
    action: 'plugin::users-permissions.user.count',
    reason: 'members have no business counting accounts',
  },
];

async function enforceUserPermissionPolicy(strapi: Core.Strapi) {
  for (const rule of USER_PERMISSION_DENYLIST) {
    const role = await strapi.db.query('plugin::users-permissions.role').findOne({
      where: { type: rule.roleType },
      select: ['id'],
    });
    if (!role) continue;

    const result = await strapi.db.query('plugin::users-permissions.permission').deleteMany({
      where: { action: rule.action, role: { id: role.id } },
    });
    if (result.count > 0) {
      strapi.log.warn(`[Permissions] Removed ${rule.action} from role "${rule.roleType}" — ${rule.reason}`);
    }
  }
}

// Every deep link's url must be <DEEP_LINK_BASE_URL>/<code>. Rewrites any that drifted (a url typed by
// hand before it became read-only, or a changed base URL), and warns about an unusable base URL.
async function repairDeepLinkUrls(strapi: Core.Strapi) {
  const configured = process.env.DEEP_LINK_BASE_URL?.trim();
  const problem = configured ? deepLinkBaseUrlProblem(configured) : null;
  if (problem) {
    strapi.log.error(`DEEP_LINK_BASE_URL "${configured}" ${problem} — using ${deepLinkBaseUrl()} instead`);
  }

  const links = await strapi.db.query('api::deep-link.deep-link').findMany({ select: ['id', 'code', 'url'] });
  let fixed = 0;
  for (const link of links) {
    if (!link.code) continue;
    const url = buildDeepLinkUrl(link.code);
    if (link.url === url) continue;
    await strapi.db.query('api::deep-link.deep-link').update({ where: { id: link.id }, data: { url } });
    fixed += 1;
  }
  if (fixed) strapi.log.info(`Repaired ${fixed} deep-link url(s)`);
}

let cleanupCache: (() => Promise<void>) | null = null;

export default {
  register({ strapi }: { strapi: Core.Strapi }) {
    registerCacheMiddleware(strapi);
  },

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await seedCategories(strapi);
    await backfillPlayerDisplayNames(strapi);
    await setPlayerMainField(strapi);
    await backfillNavigationLevel(strapi);
    await setNavigationLevelLabel(strapi);
    await seedSocialNetworks(strapi);
    await setSocialLinkLabels(strapi);
    await setSocialNetworksLabel(strapi);
    await setFieldHints(strapi, 'api::deep-link.deep-link', DEEP_LINK_FIELD_HINTS);
    await setFieldHints(strapi, 'footer.partner', FOOTER_PARTNER_FIELD_HINTS, 'components');
    await repairDeepLinkUrls(strapi);
    await enforceUserPermissionPolicy(strapi);
    cleanupCache = connectCacheRedis(strapi);
  },

  async destroy() {
    if (cleanupCache) {
      await cleanupCache();
    }
  },
};
