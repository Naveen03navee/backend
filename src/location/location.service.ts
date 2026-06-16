import { Injectable, Inject } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class LocationService {
  private readonly REDIS_KEY = 'payana:driver_locations';

  // Injecting the Redis client we defined in AppModule
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async updateDriverLocation(driverId: string, lat: number, lng: number) {
    await this.redis.geoadd(this.REDIS_KEY, lng, lat, driverId);
    await this.redis.expire(this.REDIS_KEY, 300);
    console.log(`Updated location for ${driverId}: [${lat}, ${lng}]`);
  }

  // Fix for Error 4: Explicitly defining the return type as Promise<string[]>
  async findNearbyDrivers(lat: number, lng: number, radiusInKm: number = 3): Promise<string[]> {
    const nearbyDrivers = await this.redis.geosearch(
      this.REDIS_KEY,
      'FROMLONLAT', lng, lat,
      'BYRADIUS', radiusInKm, 'km',
      'ASC' 
    );
    
    return nearbyDrivers as string[];
  }

  async removeDriverLocation(driverId: string) {
    await this.redis.zrem(this.REDIS_KEY, driverId);
    console.log(`Driver ${driverId} went offline`);
  }
}