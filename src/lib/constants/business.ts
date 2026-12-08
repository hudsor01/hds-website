/**
 * Hudson Digital Solutions business information
 * Single source of truth for company contact details
 */
export const BUSINESS_INFO = {
	/** Company legal name */
	name: 'Hudson Digital Solutions',

	/** Short display name */
	displayName: 'Hudson Digital',

	/** Primary contact email */
	email: 'hello@hudsondigitalsolutions.com',

	/**
	 * Where the owner is based. The business works online for clients
	 * anywhere and publishes no street address or phone number; this is
	 * only the city line in email footers.
	 */
	location: {
		city: 'Lewisville',
		stateCode: 'TX'
	},

	/** Social media and web presence */
	links: {
		website: 'https://hudsondigitalsolutions.com',
		facebook: 'https://www.facebook.com/hudsondigitalsolutions'
	}
} as const
