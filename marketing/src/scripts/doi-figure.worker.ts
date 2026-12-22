// The figure on a thread of its own (doi-figure.ts). It says whether it can be drawn here, then does what it is asked: a
// message is the name of one of the figure's functions and what to call it with.
import { figure } from "./doi-figure";

const say = (word: "able" | "unable" | "ready" | "lost") => postMessage(word);
const it = figure(() => say("ready"), () => say("lost"));
say(it ? "able" : "unable");
onmessage = ({ data: [name, ...rest] }: MessageEvent<[string, ...unknown[]]>) => (it as unknown as Record<string, (...rest: unknown[]) => void>)?.[name](...rest);
