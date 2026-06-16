import { Module, Global } from '@nestjs/common';
import { RideGateway } from './ride/ride.gateway';
import { LocationService } from './location/location.service';
import { AppController } from './app.controller';
import { PrismaService } from './prisma/prisma.service'; // <--- 1. Import
import Redis from 'ioredis';

@Global()
@Module({
  imports: [],
  controllers: [AppController],
  providers: [
    {
      provide: 'REDIS_CLIENT',
      useFactory: () => new Redis(6379, '127.0.0.1'),
    },
    RideGateway, 
    LocationService,
    PrismaService, // <--- 2. Add to providers
  ],
  exports: ['REDIS_CLIENT', PrismaService], // <--- 3. Export so Gateway can use it
})
export class AppModule {}