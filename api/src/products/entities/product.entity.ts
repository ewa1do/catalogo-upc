import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Subcategory } from '../../catalog/entities/subcategory.entity';

// El UPC es texto de 12 dígitos exactos: como número se perdería el cero a la izquierda.
@Entity('products')
@Unique('UQ_products_upc_code', ['upcCode'])
@Check('CHK_products_upc_code', `"upc_code" ~ '^[0-9]{12}$'`)
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'upc_code', type: 'char', length: 12 })
  upcCode: string;

  @Column({ name: 'upc_description', type: 'text', nullable: true })
  upcDescription: string | null;

  // Solo se guarda la subcategoría: la categoría sale de la relación y no puede contradecirla.
  @Column({ name: 'subcategory_code', type: 'varchar', length: 20 })
  subcategoryCode: string;

  @ManyToOne(() => Subcategory, { nullable: false })
  @JoinColumn({ name: 'subcategory_code' })
  subcategory: Subcategory;

  @Column({ name: 'date_added', type: 'timestamptz' })
  dateAdded: Date;

  @Column({ name: 'updated_date', type: 'timestamptz', nullable: true })
  updatedDate: Date | null;

  @Column({ name: 'added_by', type: 'varchar', length: 100 })
  addedBy: string;

  @Column({ name: 'modified_by', type: 'varchar', length: 100, nullable: true })
  modifiedBy: string | null;
}
