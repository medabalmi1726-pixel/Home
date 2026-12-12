import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { recipeImages, savedPlaces, searchHistory, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const safeName = (displayName?.trim() || email.split('@')[0] || 'Family Member').slice(0, 80);
    const result = await db
      .insert(users)
      .values({ uid, email, displayName: safeName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName: safeName },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listSavedPlaces(householdId: string) {
  try {
    return await db
      .select({
        id: savedPlaces.id,
        householdId: savedPlaces.householdId,
        name: savedPlaces.name,
        category: savedPlaces.category,
        notes: savedPlaces.notes,
        googlePlaceId: savedPlaces.googlePlaceId,
        createdAt: savedPlaces.createdAt,
        addedByName: users.displayName,
        addedByUid: users.uid,
      })
      .from(savedPlaces)
      .innerJoin(users, eq(savedPlaces.userId, users.id))
      .where(eq(savedPlaces.householdId, householdId))
      .orderBy(desc(savedPlaces.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to list saved places:', error);
    throw new Error('Unable to load saved places. Please try again later.', { cause: error });
  }
}

export async function createSavedPlace(input: {
  userId: number;
  householdId: string;
  name: string;
  category: string;
  notes: string;
  googlePlaceId: string;
}) {
  try {
    const result = await db
      .insert(savedPlaces)
      .values({
        userId: input.userId,
        householdId: input.householdId,
        name: input.name,
        category: input.category,
        notes: input.notes,
        googlePlaceId: input.googlePlaceId,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to create saved place:', error);
    throw new Error('Unable to save this place. Please try again later.', { cause: error });
  }
}

export async function deleteSavedPlace(placeId: number, householdId: string, userId: number) {
  try {
    const deleted = await db
      .delete(savedPlaces)
      .where(
        and(
          eq(savedPlaces.id, placeId),
          eq(savedPlaces.householdId, householdId),
          eq(savedPlaces.userId, userId)
        )
      )
      .returning({ id: savedPlaces.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete saved place:', error);
    throw new Error('Unable to remove saved place. Please try again later.', { cause: error });
  }
}

export async function recordSearchHistory(input: {
  userId: number;
  householdId: string;
  queryText: string;
  modality: string;
  matchCount: number;
}) {
  try {
    const result = await db
      .insert(searchHistory)
      .values({
        userId: input.userId,
        householdId: input.householdId,
        queryText: input.queryText,
        modality: input.modality,
        matchCount: input.matchCount,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to record search history:', error);
    throw new Error('Unable to save search history.', { cause: error });
  }
}

export async function listRecentSearchHistory(householdId: string, limitCount = 8) {
  try {
    return await db
      .select({
        id: searchHistory.id,
        queryText: searchHistory.queryText,
        modality: searchHistory.modality,
        matchCount: searchHistory.matchCount,
        createdAt: searchHistory.createdAt,
        memberName: users.displayName,
      })
      .from(searchHistory)
      .innerJoin(users, eq(searchHistory.userId, users.id))
      .where(eq(searchHistory.householdId, householdId))
      .orderBy(desc(searchHistory.createdAt))
      .limit(limitCount);
  } catch (error) {
    console.error('Failed to load search history:', error);
    throw new Error('Unable to load recent searches.', { cause: error });
  }
}

export async function saveRecipeImage(input: {
  id: string;
  userId: number;
  householdId: string;
  mimeType: string;
  dataBase64: string;
}) {
  try {
    const result = await db
      .insert(recipeImages)
      .values({
        id: input.id,
        userId: input.userId,
        householdId: input.householdId,
        mimeType: input.mimeType,
        dataBase64: input.dataBase64,
      })
      .returning({ id: recipeImages.id, mimeType: recipeImages.mimeType });
    return result[0];
  } catch (error) {
    console.error('Failed to save recipe image:', error);
    throw new Error('Unable to upload dish photo right now.', { cause: error });
  }
}

export async function getRecipeImage(imageId: string, householdId: string) {
  try {
    const result = await db
      .select({
        id: recipeImages.id,
        mimeType: recipeImages.mimeType,
        dataBase64: recipeImages.dataBase64,
      })
      .from(recipeImages)
      .where(and(eq(recipeImages.id, imageId), eq(recipeImages.householdId, householdId)))
      .limit(1);
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to load recipe image:', error);
    throw new Error('Unable to load dish photo.', { cause: error });
  }
}
