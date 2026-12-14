/** Which translator and speech recogniser to use. The free ones run on this device. */
export type Engine = 'quick' | 'better' | 'openai';
/** What reads Chinese aloud: the device's own voice, or a better one that is downloaded. */
export type Voice = 'device' | 'better';
