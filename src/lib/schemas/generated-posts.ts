/**
 * Blog posts written by the homelab model and accepted by /api/blog/submit.
 * Table: generated_blog_posts
 *
 * Only accepted posts are stored: the route validates first and returns the
 * reasons for a rejected draft to the caller, so nothing here is a draft.
 * scripts/blog/build.ts reads this table once per Vercel build and compiles
 * the rows with content/blog into the same generated module, so serving a
 * post never touches the database.
 */
import { date, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { z } from 'zod'

export const generatedBlogPosts = pgTable('generated_blog_posts', {
	id: uuid('id').primaryKey().defaultRandom(),
	slug: text('slug').notNull().unique(),
	title: text('title').notNull(),
	excerpt: text('excerpt').notNull(),
	/** Markdown, the same format as a content/blog body. */
	body: text('body').notNull(),
	tags: text('tags').array().notNull(),
	targetKeyword: text('target_keyword').notNull(),
	/** UTC calendar day the post went live. */
	publishedAt: date('published_at', { mode: 'string' }).notNull(),
	/** UTC calendar day of the last real content change. */
	updatedAt: date('updated_at', { mode: 'string' }).notNull(),
	/** Model that wrote the post, for the record. */
	model: text('model'),
	createdAt: timestamp('created_at', { withTimezone: true })
		.notNull()
		.defaultNow()
})

/** Body of POST /api/blog/submit, one draft from the homelab model. */
export const generatedPostSubmitSchema = z.object({
	title: z.string().trim().min(1).max(200),
	slug: z
		.string()
		.trim()
		.max(100)
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case'),
	excerpt: z.string().trim().min(1).max(400),
	body: z.string().trim().min(1).max(100_000),
	tags: z.array(z.string().trim().min(1)).min(1).max(5),
	targetKeyword: z.string().trim().min(1).max(100),
	model: z.string().trim().max(100).optional()
})
