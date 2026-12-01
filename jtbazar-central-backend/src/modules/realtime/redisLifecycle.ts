export type RedisClientRole = 'publisher' | 'subscriber';

export class RedisAdapterLifecycle {
  private publisherReady = false;
  private subscriberReady = false;
  private adapterInstalled = false;

  update(role: RedisClientRole, ready: boolean, installAdapter: () => void): boolean {
    if (role === 'publisher') this.publisherReady = ready;
    else this.subscriberReady = ready;

    if (!this.publisherReady || !this.subscriberReady) this.adapterInstalled = false;

    if (this.publisherReady && this.subscriberReady && !this.adapterInstalled) {
      installAdapter();
      this.adapterInstalled = true;
    }
    return this.isReady();
  }

  isReady(): boolean {
    return this.publisherReady && this.subscriberReady && this.adapterInstalled;
  }

  isAdapterInstalled(): boolean {
    return this.adapterInstalled;
  }

  reset(): void {
    this.publisherReady = false;
    this.subscriberReady = false;
    this.adapterInstalled = false;
  }
}
