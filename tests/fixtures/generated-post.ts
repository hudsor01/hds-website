/**
 * A generated post that passes every rule in scripts/blog/generated.ts.
 * Tests override one field at a time to trip a single rule.
 */
import type { GeneratedPost } from '../../scripts/blog/generated'

/** Four distinct sentences, so no sentence repeats across the body. */
function paragraph(section: number, note: number): string {
	return [
		`In section ${section}, note ${note} says a booking page has one job: it shows a visitor what the service covers.`,
		`Note ${note} of section ${section} explains what happens after they ask for a time and how quickly someone answers.`,
		`For section ${section} I build the page so the next step is obvious on a phone at note ${note}.`,
		`Section ${section} keeps the form short at note ${note} and asks only for what you need to call them back.`
	].join(' ')
}

/** About 1,300 words: twelve sections of two paragraphs each. */
function body(): string {
	const sections: string[] = [
		'Start with the [cost estimator](/tools/cost-estimator) if you want a sense of scope first.'
	]
	for (let i = 1; i <= 12; i++) {
		sections.push(`## Step ${i}`, paragraph(i, 1), paragraph(i, 2))
	}
	sections.push(
		'When you are ready, [send me a note](/contact) and I will take a look.'
	)
	return sections.join('\n\n')
}

export function generatedPostFixture(
	overrides: Partial<GeneratedPost> = {}
): GeneratedPost {
	return {
		slug: 'gutter-cleaning-booking-page',
		title: 'Planning a Gutter Cleaning Booking Page',
		excerpt:
			'What a gutter cleaning booking page needs so a homeowner can pick a time from a phone without calling and finish the short form in under a minute.',
		body: body(),
		tags: ['home-services'],
		targetKeyword: 'gutter cleaning booking page',
		publishedAt: '2026-12-07',
		updatedAt: '2026-12-07',
		...overrides
	}
}
