import pino from 'pino';

async function createPrettyStream() {
	if (process.env.NODE_ENV === 'production') return undefined;

	try {
		const { default: pinoPretty } = await import('pino-pretty');
		return pinoPretty({ colorize: true });
	} catch {
		return undefined;
	}
}

const prettyStream = await createPrettyStream();

const logger = pino({ level: process.env.LOG_LEVEL || 'info' }, prettyStream);

export default logger;
