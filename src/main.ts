import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import * as express from 'express';
import { existsSync } from 'fs';
import { join } from 'path';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  
  // Enable CORS cross-origin interactions for frontend mobile/web apps
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  const adminPath = join(__dirname, '..', 'admin');
  const adminDist = join(adminPath, 'dist');

  if (existsSync(adminDist)) {
    app.use('/admin', express.static(adminDist));
  } else {
    app.use('/admin', express.static(adminPath));
  }

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`🚀 PAYANA Central Engine running on: http://localhost:${port}`);
  console.log(`📊 Admin dashboard available at: http://localhost:${port}/admin`);
}
bootstrap();