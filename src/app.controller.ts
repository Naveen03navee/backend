import { Controller, Get, Post, Body, Param, Query, Patch } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  // 1. NEW: The Login / Registration API
  @Post('login')
  async loginUser(
    @Body()
    body: {
      phone: string;
      name: string;
      role: string;
      carType?: string;
      vehicleModel?: string;
      vehicleNumber?: string;
      licenseNumber?: string;
      vehicleIsElectric?: boolean;
      batteryPercent?: number;
    },
  ) {
    console.log(`[API] Login attempt for phone: ${body.phone}`);

    const user = await this.prisma.user.upsert({
      where: { phone: body.phone },
      update: {
        name: body.name || undefined,
        carType: body.carType ?? undefined,
        vehicleModel: body.vehicleModel ?? undefined,
        vehicleNumber: body.vehicleNumber ?? undefined,
        licenseNumber: body.licenseNumber ?? undefined,
        vehicleIsElectric: body.vehicleIsElectric ?? undefined,
        batteryPercent: body.batteryPercent ?? undefined,
      },
      create: {
        phone: body.phone,
        name: body.name || 'PAYANA User',
        role: body.role,
        carType: body.carType,
        vehicleModel: body.vehicleModel,
        vehicleNumber: body.vehicleNumber,
        licenseNumber: body.licenseNumber,
        vehicleIsElectric: body.vehicleIsElectric,
        batteryPercent: body.batteryPercent,
      },
    });

    console.log(`[API] User authenticated: ${user.id}`);
    return user;
  }
  // NEW: Calculate Total Earnings for a Driver
  @Get('earnings/:driverId')
  async getDriverEarnings(@Param('driverId') driverId: string) {
    console.log(`[API] Calculating earnings for driver: ${driverId}`);
    
    // Ask Prisma to SUM the 'fare' column for all completed rides
    const result = await this.prisma.ride.aggregate({
      _sum: { fare: true },
      where: { 
        driverId: driverId, 
        status: 'COMPLETED' // Only count finished rides!
      },
    });

    // If result._sum.fare is null, return 0
    return { totalEarnings: result._sum.fare || 0 };
  }

  // 2. Existing Ride History API
  @Get('history/:riderId')
  async getRideHistory(@Param('riderId') riderId: string) {
    console.log(`[API] Fetching ride history for ${riderId}...`);
    return this.prisma.ride.findMany({
      where: { riderId: riderId },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('admin/metrics')
  async getAdminMetrics() {
    const totalDrivers = await this.prisma.user.count({ where: { role: 'DRIVER' } });
    const totalRiders = await this.prisma.user.count({ where: { role: 'RIDER' } });
    const totalRides = await this.prisma.ride.count();
    const totalCompleted = await this.prisma.ride.count({ where: { status: 'COMPLETED' } });
    const totalEarnings = await this.prisma.ride.aggregate({
      _sum: { fare: true },
    });

    return {
      totalDrivers,
      totalRiders,
      totalRides,
      totalCompleted,
      totalEarnings: totalEarnings._sum.fare || 0,
    };
  }

  @Get('admin/users')
  async getAllUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  // Toggle driver/rider active flag
  @Patch('admin/users/:id/activate')
  async activateUser(@Param('id') id: string, @Body() body: { isActive: boolean }) {
    return this.prisma.user.update({ where: { id }, data: { isActive: body.isActive } });
  }

  @Get('admin/rides')
  async getAllRides(@Query('page') page = '1', @Query('limit') limit = '50') {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const l = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (p - 1) * l;

    const [items, total] = await Promise.all([
      this.prisma.ride.findMany({ orderBy: { createdAt: 'desc' }, take: l, skip }),
      this.prisma.ride.count(),
    ]);

    return { page: p, limit: l, total, items };
  }

  // Weekly stats for charts: trips and earnings per day for last 7 days
  @Get('admin/rides/weekly-stats')
  async getWeeklyRideStats() {
    const now = new Date();
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    start.setHours(0, 0, 0, 0);

    const rides = await this.prisma.ride.findMany({
      where: { createdAt: { gte: start } },
      orderBy: { createdAt: 'asc' },
    });

    const map: Record<string, { trips: number; earnings: number }> = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      map[key] = { trips: 0, earnings: 0 };
    }

    for (const r of rides) {
      const key = r.createdAt.toISOString().slice(0, 10);
      if (!map[key]) map[key] = { trips: 0, earnings: 0 };
      map[key].trips += 1;
      map[key].earnings += r.fare || 0;
    }

    const result = Object.keys(map)
      .sort()
      .map((k) => ({ date: k, trips: map[k].trips, earnings: map[k].earnings }));

    return result;
  }

  // Fare estimate endpoint
  @Get('fare')
  async estimateFare(@Query('pickupLat') pickupLat: string, @Query('pickupLng') pickupLng: string, @Query('dropLat') dropLat: string, @Query('dropLng') dropLng: string, @Query('rideType') rideType = 'mini') {
    const a = { lat: parseFloat(pickupLat), lng: parseFloat(pickupLng) };
    const b = { lat: parseFloat(dropLat), lng: parseFloat(dropLng) };
    function haversine(p1: { lat: number; lng: number }, p2: { lat: number; lng: number }) {
      const R = 6371; // km
      const toRad = (d: number) => (d * Math.PI) / 180;
      const dLat = toRad(p2.lat - p1.lat);
      const dLon = toRad(p2.lng - p1.lng);
      const lat1 = toRad(p1.lat);
      const lat2 = toRad(p2.lat);
      const aVal = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
      const c = 2 * Math.atan2(Math.sqrt(aVal), Math.sqrt(1 - aVal));
      return R * c;
    }

    const distKm = haversine(a, b);

    // Simple pricing model
    const rates: Record<string, { base: number; perKm: number }> = {
      mini: { base: 30, perKm: 10 },
      prime: { base: 40, perKm: 12 },
      sedan: { base: 45, perKm: 11 },
      suv: { base: 60, perKm: 15 },
    };

    const r = rates[rideType] || rates['mini'];
    const fare = Math.max(r.base, Math.round(r.base + distKm * r.perKm));

    return { distanceKm: Number(distKm.toFixed(2)), fare };
  }

  // Create ride record (PENDING) and return the ride
  @Post('rides')
  async createRide(
    @Body()
    body: {
      riderId: string;
      pickupLat: number;
      pickupLng: number;
      dropLat?: number;
      dropLng?: number;
      fare: number;
      rideType: string;
      distanceKm?: number;
      etaSeconds?: number;
    },
  ) {
    const ride = await this.prisma.ride.create({
      data: {
        riderId: body.riderId,
        driverId: '',
        rideType: body.rideType,
        pickupLat: body.pickupLat,
        pickupLng: body.pickupLng,
        dropLat: body.dropLat ?? undefined,
        dropLng: body.dropLng ?? undefined,
        distanceKm: body.distanceKm ?? undefined,
        etaSeconds: body.etaSeconds ?? undefined,
        fare: body.fare,
        status: 'PENDING',
      },
    });

    return ride;
  }

  // 3. Existing Seed Fake Drivers API
  @Get('seed-drivers')
  async seedFakeDrivers() {
    return { status: 'SUCCESS', message: 'Use the Driver App instead!' };
  }
}