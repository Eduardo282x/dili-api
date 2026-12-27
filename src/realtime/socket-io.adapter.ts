import { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { Server, ServerOptions } from 'socket.io';
import { CORS_METHODS } from '../config/cors.config';

export class SocketIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly corsOrigins: string[],
  ) {
    super(app);
  }

  override createIOServer(
    port: number | undefined,
    options?: ServerOptions,
  ): Server {
    const serverOptions = {
      ...options,
      serveClient: false,
      cors: {
        origin: this.corsOrigins,
        methods: CORS_METHODS,
      },
    } as ServerOptions;

    return super.createIOServer(port, serverOptions);
  }
}
