import type { Socket } from "node:net";

export class SocketBuffer {
  private buf = Buffer.alloc(0);

  constructor(private readonly socket: Socket) {
    socket.on("data", (chunk) => {
      this.buf = Buffer.concat([this.buf, chunk]);
    });
  }

  async readExact(n: number): Promise<Buffer> {
    while (this.buf.length < n) {
      await new Promise<void>((res, rej) => {
        const onData = () => {
          if (this.buf.length >= n) {
            this.socket.off("error", onErr);
            res();
          }
        };
        const onErr = (e: Error) => {
          this.socket.off("data", onData);
          rej(e);
        };
        this.socket.on("data", onData);
        this.socket.once("error", onErr);
        if (this.buf.length >= n) {
          this.socket.off("error", onErr);
          res();
        }
      });
    }
    const out = this.buf.subarray(0, n);
    this.buf = this.buf.subarray(n);
    return out;
  }

  async readLine(): Promise<string> {
    while (true) {
      const idx = this.buf.indexOf(0x0a);
      if (idx >= 0) {
        const line = this.buf.subarray(0, idx).toString("utf8").replace(/\r$/, "");
        this.buf = this.buf.subarray(idx + 1);
        return line;
      }
      await new Promise<void>((res, rej) => {
        const onData = () => {
          if (this.buf.indexOf(0x0a) >= 0) {
            this.socket.off("error", onErr);
            res();
          }
        };
        const onErr = (e: Error) => rej(e);
        this.socket.on("data", onData);
        this.socket.once("error", onErr);
      });
    }
  }
}