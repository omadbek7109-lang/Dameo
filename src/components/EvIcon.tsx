/** the owner's Event icons (public/event/i-*.webp), in line with text */
export type EvIconName = 'double' | 'king' | 'bomb' | 'gift' | 'skip' | 'lucky' | 'mine' | 'warn' | 'boom';
export const EvIcon = ({ n }: { n: EvIconName }) => <img className="ev-i" src={`event/i-${n}.webp`} alt="" aria-hidden="true" />;
