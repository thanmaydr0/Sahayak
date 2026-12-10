import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';
import type { OpportunityKind } from '@/lib/opportunities';
import type { OpportunityChecklist } from '@/lib/checklists';

export type SavedOpportunity = {
  id?: string;
  item_key: string;
  item_kind: OpportunityKind;
  title: string;
  organization: string;
  summary: string | null;
  benefit_or_stipend: string | null;
  deadline_date: string | null;
  official_url: string;
  application_url: string | null;
  guideline_url: string | null;
  checklist_json: OpportunityChecklist | null;
  checked_item_ids: string[];
  updated_at?: string;
};

function localKey(userId: string) {
  return `sahayak:wishlist:v1:${userId}`;
}

export function makeWishlistKey(officialUrl: string, fallbackTitle?: string): string {
  const cleanUrl = (officialUrl || '')
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .split('#')[0]
    .replace(/\/+$/, '');
  const base = cleanUrl || (fallbackTitle || 'item').toLowerCase();
  const slug = base.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 140);
  return slug.length >= 2 ? slug : 'saved-opportunity';
}

async function readLocalWishlist(userId: string): Promise<SavedOpportunity[]> {
  const raw = await AsyncStorage.getItem(localKey(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedOpportunity[]) : [];
  } catch {
    return [];
  }
}

async function writeLocalWishlist(userId: string, items: SavedOpportunity[]): Promise<void> {
  await AsyncStorage.setItem(localKey(userId), JSON.stringify(items)).catch(() => undefined);
}

export async function listSavedOpportunities(userId: string): Promise<SavedOpportunity[]> {
  try {
    const { data, error } = await supabase
      .from('saved_opportunities')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    if (!error && Array.isArray(data)) {
      const items = data as SavedOpportunity[];
      await writeLocalWishlist(userId, items);
      return items;
    }
  } catch {
    // Offline fallback below.
  }
  return readLocalWishlist(userId);
}

export async function saveToWishlist(
  userId: string,
  item: Omit<SavedOpportunity, 'id' | 'item_key' | 'checked_item_ids' | 'checklist_json' | 'updated_at'> & {
    item_key?: string;
    checklist_json?: OpportunityChecklist | null;
    checked_item_ids?: string[];
  },
): Promise<SavedOpportunity> {
  const itemKey = item.item_key || makeWishlistKey(item.official_url, item.title);
  const nowIso = new Date().toISOString();

  const existingLocal = await readLocalWishlist(userId);
  const prev = existingLocal.find((x) => x.item_key === itemKey);

  const nextEntry: SavedOpportunity = {
    item_key: itemKey,
    item_kind: item.item_kind,
    title: item.title.slice(0, 230),
    organization: (item.organization || 'Issuing authority').slice(0, 175),
    summary: item.summary ? item.summary.slice(0, 1000) : null,
    benefit_or_stipend: item.benefit_or_stipend ? item.benefit_or_stipend.slice(0, 220) : null,
    deadline_date: item.deadline_date && /^\d{4}-\d{2}-\d{2}$/.test(item.deadline_date) ? item.deadline_date : null,
    official_url: item.official_url,
    application_url: item.application_url || null,
    guideline_url: item.guideline_url || null,
    checklist_json: item.checklist_json ?? prev?.checklist_json ?? null,
    checked_item_ids: item.checked_item_ids ?? prev?.checked_item_ids ?? [],
    updated_at: nowIso,
  };

  const mergedLocal = [nextEntry, ...existingLocal.filter((x) => x.item_key !== itemKey)];
  await writeLocalWishlist(userId, mergedLocal);

  try {
    await supabase.from('saved_opportunities').upsert(
      {
        ...nextEntry,
        user_id: userId,
      },
      { onConflict: 'user_id,item_key' },
    );
  } catch {
    // Local cache preserves wishlist seamlessly offline.
  }

  return nextEntry;
}

export async function removeFromWishlist(userId: string, itemKey: string): Promise<void> {
  const existing = await readLocalWishlist(userId);
  await writeLocalWishlist(
    userId,
    existing.filter((x) => x.item_key !== itemKey),
  );
  try {
    await supabase.from('saved_opportunities').delete().eq('user_id', userId).eq('item_key', itemKey);
  } catch {
    // Already removed locally.
  }
}

export async function updateWishlistChecklistProgress(
  userId: string,
  itemKey: string,
  checklist: OpportunityChecklist | null,
  checkedIds: string[],
): Promise<void> {
  const existing = await readLocalWishlist(userId);
  const idx = existing.findIndex((x) => x.item_key === itemKey);
  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      checklist_json: checklist ?? existing[idx].checklist_json,
      checked_item_ids: checkedIds,
      updated_at: new Date().toISOString(),
    };
    await writeLocalWishlist(userId, existing);
  }

  try {
    await supabase
      .from('saved_opportunities')
      .update({
        ...(checklist ? { checklist_json: checklist } : {}),
        checked_item_ids: checkedIds,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('item_key', itemKey);
  } catch {
    // Local state persists across restarts even offline.
  }
}
