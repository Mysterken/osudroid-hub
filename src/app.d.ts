import type { Logger } from 'pino';

declare global {
	namespace App {
		interface Locals {
			logger: Logger;
		}
		interface PageState {
			/** Set on history entries created by opening a tournament match popup. */
			openedMatch?: boolean;
		}
	}
}

export {};
