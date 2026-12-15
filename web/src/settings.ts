/** Which translator and speech recogniser to use. The free ones run on this device. */
export type Engine = 'quick' | 'better' | 'google' | 'openai';
/** What reads Chinese aloud: the device's own voice, or a better one that is downloaded. */
export type Voice = 'device' | 'better';
/** Which side of the conversation the list of people is on, on a wide screen. */
export type ListSide = 'left' | 'right';
