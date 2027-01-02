import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  }

  create(userId: string, input: CreateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      if (input.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      return tx.address.create({ data: { userId, label: input.label, city: input.city, subCity: input.subCity, woreda: input.woreda, street: input.street, latitude: input.latitude, longitude: input.longitude, isDefault: input.isDefault ?? false } });
    });
  }

  async update(userId: string, id: string, input: UpdateAddressDto) {
    const address = await this.prisma.address.findFirst({ where: { id, userId }, select: { id: true } });
    if (!address) throw new NotFoundException('Address not found');
    return this.prisma.$transaction(async (tx) => {
      if (input.isDefault) await tx.address.updateMany({ where: { userId, id: { not: id } }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: { label: input.label, city: input.city, subCity: input.subCity, woreda: input.woreda, street: input.street, latitude: input.latitude, longitude: input.longitude, isDefault: input.isDefault } });
    });
  }

  async remove(userId: string, id: string): Promise<{ deleted: true }> {
    const result = await this.prisma.address.deleteMany({ where: { id, userId } });
    if (!result.count) throw new NotFoundException('Address not found');
    return { deleted: true };
  }
}
