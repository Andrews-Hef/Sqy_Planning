import { Body, Controller, Delete, HttpCode, Injectable, NotFoundException, Param, Patch, Post } from '@nestjs/common'
import { PartialType } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { Roles } from '../auth/decorators'
import { toSong } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

export class CreateSongDto {
  @IsOptional() @IsUUID() id?: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Le titre est obligatoire.' }) @MaxLength(200) title: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) author?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) key?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) ccli?: string
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) link?: string
  @IsOptional() @IsString() @MaxLength(20_000) lyrics?: string
}
class UpdateSongDto extends PartialType(CreateSongDto) {}

@Injectable()
export class SongsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateSongDto) {
    return toSong(await this.prisma.song.create({ data: dto }))
  }

  async update(id: string, dto: UpdateSongDto) {
    await this.ensure(id)
    const { id: _id, ...data } = dto
    return toSong(await this.prisma.song.update({ where: { id }, data }))
  }

  /** Plan items keep their title; only the link to the library is removed. */
  async remove(id: string) {
    await this.ensure(id)
    await this.prisma.song.delete({ where: { id } })
  }

  private async ensure(id: string) {
    if (!(await this.prisma.song.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Chant introuvable')
  }
}

@Roles('admin')
@Controller('songs')
export class SongsController {
  constructor(private readonly service: SongsService) {}

  @Post()
  create(@Body() dto: CreateSongDto) {
    return this.service.create(dto)
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSongDto) {
    return this.service.update(id, dto)
  }

  @Delete(':id') @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.service.remove(id)
  }
}
