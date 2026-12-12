import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Family Member'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedPlaces = pgTable('saved_places', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  householdId: text('household_id').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  notes: text('notes').notNull().default(''),
  googlePlaceId: text('google_place_id').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const searchHistory = pgTable('search_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  householdId: text('household_id').notNull(),
  queryText: text('query_text').notNull(),
  modality: text('modality').notNull().default('text'),
  matchCount: integer('match_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const recipeImages = pgTable('recipe_images', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  householdId: text('household_id').notNull(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  savedPlaces: many(savedPlaces),
  searchHistory: many(searchHistory),
  recipeImages: many(recipeImages),
}));

export const savedPlacesRelations = relations(savedPlaces, ({ one }) => ({
  owner: one(users, {
    fields: [savedPlaces.userId],
    references: [users.id],
  }),
}));

export const searchHistoryRelations = relations(searchHistory, ({ one }) => ({
  owner: one(users, {
    fields: [searchHistory.userId],
    references: [users.id],
  }),
}));

export const recipeImagesRelations = relations(recipeImages, ({ one }) => ({
  owner: one(users, {
    fields: [recipeImages.userId],
    references: [users.id],
  }),
}));
