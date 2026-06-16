import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { LocationService } from '../location/location.service';
import { PrismaService } from '../prisma/prisma.service';

@WebSocketGateway({ cors: true })
export class RideGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly locationService: LocationService,
    private readonly prisma: PrismaService,
  ) {}

  handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
  }

  // 1. Driver updates their location on the grid
  @SubscribeMessage('update_location')
  async handleLocationUpdate(
    @MessageBody() data: { driverId: string; lat: number; lng: number },
    @ConnectedSocket() client: Socket,
  ) {
    console.log(`[Ride Engine] update_location from driver ${data.driverId}: ${data.lat}, ${data.lng}`);
    await this.locationService.updateDriverLocation(data.driverId, data.lat, data.lng);
  }

  // 2. Rider requests a ride
  @SubscribeMessage('request_ride')
  async handleRideRequest(
    @MessageBody()
    data: {
      riderId: string;
      pickupLat: number;
      pickupLng: number;
      dropLat: number;
      dropLng: number;
      fare: number;
      rideType: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    console.log(`[Ride Engine] Ride requested by Rider ${data.riderId}`);

    // Create the PENDING ride in the database
    const ride = await this.prisma.ride.create({
      data: {
        riderId: data.riderId,
        driverId: '', // Will be filled when accepted
        rideType: data.rideType,
        pickupLat: data.pickupLat,
        pickupLng: data.pickupLng,
        dropLat: data.dropLat,
        dropLng: data.dropLng,
        fare: data.fare,
        status: 'PENDING',
      },
    });

    // Find nearby drivers within 5km and broadcast the request
    const nearbyDrivers = await this.locationService.findNearbyDrivers(data.pickupLat, data.pickupLng, 5);
    console.log(`[Ride Engine] Broadcasting to ${nearbyDrivers.length} nearby drivers.`);

    nearbyDrivers.forEach((driverId) => {
      this.server.emit(`ride_request_${driverId}`, { ...data, rideId: ride.id });
    });
  }

  // 3. Driver accepts the ride
  @SubscribeMessage('accept_ride')
  async handleAcceptRide(
    @MessageBody() data: { driverId: string; riderId: string; rideId: string; driverLocation: { lat: number, lng: number } },
    @ConnectedSocket() client: Socket,
  ) {
    console.log(`[Ride Engine] Driver ${data.driverId} accepted ride ${data.rideId}`);

    // Update database
    await this.prisma.ride.update({
      where: { id: data.rideId },
      data: { driverId: data.driverId, status: 'ACCEPTED' },
    });

    // Notify the Rider
    this.server.emit(`ride_accepted_${data.riderId}`, {
      driverId: data.driverId,
      driverLocation: data.driverLocation,
    });
  }

  // 4. Update Trip Status (Arrived, In Progress, Completed)
  @SubscribeMessage('update_trip_status')
  async handleTripStatusUpdate(
    @MessageBody() data: { driverId: string; riderId: string; status: string },
    @ConnectedSocket() client: Socket,
  ) {
    console.log(`[Ride Engine] Trip status updated to ${data.status} for rider ${data.riderId}`);

    const activeRides = await this.prisma.ride.findMany({
      where: { driverId: data.driverId, riderId: data.riderId, status: { not: 'COMPLETED' } },
      orderBy: { createdAt: 'desc' },
    });

    if (activeRides.length > 0) {
      await this.prisma.ride.update({
        where: { id: activeRides[0].id },
        data: { status: data.status },
      });
    }

    this.server.emit(`ride_update_${data.riderId}`, {
      status: data.status,
      driverId: data.driverId,
    });
  }

  // 5. Stream Live GPS from Driver to Rider
  @SubscribeMessage('driver_live_location')
  handleLiveLocation(
    @MessageBody() data: { driverId: string; lat: number; lng: number },
  ) {
    this.server.emit(`tracking_${data.driverId}`, {
      lat: data.lat,
      lng: data.lng,
    });
  }

  // 6. Handle Ride Cancellations
  @SubscribeMessage('cancel_ride')
  async handleCancelRide(
    @MessageBody() data: { riderId: string; driverId?: string; role: string }
  ) {
    console.log(`[Ride Engine] Ride cancelled by ${data.role} (Rider: ${data.riderId})`);

    // Find the active ride and mark it CANCELLED
    const activeRides = await this.prisma.ride.findMany({
      where: { riderId: data.riderId, status: { in: ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] } },
      orderBy: { createdAt: 'desc' }
    });

    if (activeRides.length > 0) {
      await this.prisma.ride.update({
        where: { id: activeRides[0].id },
        data: { status: 'CANCELLED' },
      });
    }

    // Cross-notify the other party
    if (data.role === 'RIDER' && data.driverId) {
      this.server.emit(`ride_cancelled_${data.driverId}`, { message: 'The rider cancelled the trip.' });
    } else if (data.role === 'DRIVER') {
      this.server.emit(`ride_cancelled_${data.riderId}`, { message: 'The driver cancelled the trip.' });
    }
  }
}