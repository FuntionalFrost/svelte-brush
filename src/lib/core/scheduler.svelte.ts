export type TickCallback = (dt: number, elapsed: number) => void;

interface ScheduledTask {
	id: string;
	priority: number;
	callback: TickCallback;
}

/**
 * Priority-ordered frame loop scheduler.
 * Lower numbers execute earlier in the frame:
 *   -100: physics / spring integration
 *      0: user frame callbacks
 *     50: WebGPU compute shader dispatch
 *    100: primary 3D render pass
 *    200: hybrid 2D HUD overlay pass
 */
export class FrameScheduler {
	private tasks: ScheduledTask[] = [];
	private nextId = 0;
	taskCount = $state(0);

	register(callback: TickCallback, priority = 0): () => void {
		const id = `tick-${++this.nextId}`;
		this.tasks = [...this.tasks, { id, priority, callback }].sort(
			(a, b) => a.priority - b.priority
		);
		this.taskCount = this.tasks.length;

		return () => {
			this.tasks = this.tasks.filter((task) => task.id !== id);
			this.taskCount = this.tasks.length;
		};
	}

	step(dt: number, elapsed: number): void {
		for (let i = 0; i < this.tasks.length; i++) {
			this.tasks[i].callback(dt, elapsed);
		}
	}

	clear(): void {
		this.tasks = [];
		this.taskCount = 0;
	}
}
