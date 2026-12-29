// What the follower should do, given the leader's state and its own.
export function decide(leader, own, delayMs) {
    if (!leader || !leader.videoId || leader.age > 5000) return { type: 'none' };
    if (leader.videoId !== own.videoId) return { type: 'open', videoId: leader.videoId };
    const target = leader.time + (leader.paused ? 0 : (leader.age + delayMs) / 1000);
    const diff = target - own.time;
    const seek = Math.abs(diff) > 0.7;
    const rate = seek || leader.paused || Math.abs(diff) < 0.15 ? 1 : diff > 0 ? 1.05 : 0.95;
    return { type: 'follow', paused: leader.paused, seekTo: seek ? target : null, rate };
}
