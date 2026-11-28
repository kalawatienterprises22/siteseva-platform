-- Seed selectable product / machine / service types for smart matching.
BEGIN;
INSERT INTO marketplace_service_types(subcategory_id,service_key,name,sort_order)
SELECT s.id,v.service_key,v.name,v.sort_order FROM (VALUES
('MACHINERY','JCB','JCB_3DX','JCB 3DX',1),('MACHINERY','JCB','JCB_4DX','JCB 4DX',2),('MACHINERY','JCB','JCB_NXT','JCB NXT',3),
('MACHINERY','POCLAIN','EXCAVATOR_20T','20 Ton Excavator',1),('MACHINERY','POCLAIN','EXCAVATOR_30T','30 Ton Excavator',2),('MACHINERY','POCLAIN','EXCAVATOR_40T','40 Ton Excavator',3),
('MACHINERY','HYDRA','HYDRA_12T','12 Ton Hydra',1),('MACHINERY','HYDRA','HYDRA_14T','14 Ton Hydra',2),
('MACHINERY','CRANE','CRANE_25T','25 Ton Crane',1),('MACHINERY','CRANE','CRANE_50T','50 Ton Crane',2),('MACHINERY','CRANE','CRANE_100T','100 Ton Crane',3),
('MACHINERY','DUMPER','DUMPER_10T','10 Wheel Dumper',1),('MACHINERY','DUMPER','DUMPER_16T','16 Wheel Dumper',2),
('MACHINERY','AJAX','TRANSIT_MIXER','Transit Mixer',1),('MACHINERY','AJAX','CONCRETE_MIXER','Concrete Mixer',2),
('DRIVERS','JCB_DRIVER','JCB_OPERATOR','JCB Operator',1),('DRIVERS','POCLAIN_OPERATOR','POCLAIN_OPERATOR_20T','Poclain Operator 20T+',1),('DRIVERS','CRANE_OPERATOR','CRANE_OPERATOR_CERTIFIED','Certified Crane Operator',1),
('MATERIALS','AGGREGATE','AGG_10MM','10mm Aggregate',1),('MATERIALS','AGGREGATE','AGG_20MM','20mm Aggregate',2),('MATERIALS','AGGREGATE','AGG_40MM','40mm Aggregate',3),
('MATERIALS','SAND','RIVER_SAND','River Sand',1),('MATERIALS','SAND','M_SAND','M-Sand',2),
('MATERIALS','CEMENT','OPC_53','OPC 53 Grade Cement',1),('MATERIALS','CEMENT','PPC','PPC Cement',2),
('MATERIALS','STEEL','TMT_FE500','TMT Fe500 Steel',1),('MATERIALS','STEEL','TMT_FE550','TMT Fe550 Steel',2),
('MATERIALS','RMC','RMC_M20','RMC M20',1),('MATERIALS','RMC','RMC_M25','RMC M25',2),('MATERIALS','RMC','RMC_M30','RMC M30',3),
('TRANSPORT','TRUCK','TRUCK_10W','10 Wheel Truck',1),('TRANSPORT','TRAILER','LOW_BED_TRAILER','Low Bed Trailer',1),('TRANSPORT','TRACTOR','TRACTOR_TROLLEY','Tractor Trolley',1)
) v(category_key,subcategory_key,service_key,name,sort_order)
JOIN marketplace_categories c ON c.category_key=v.category_key
JOIN marketplace_subcategories s ON s.category_id=c.id AND s.subcategory_key=v.subcategory_key
ON CONFLICT(subcategory_id,service_key) DO NOTHING;
COMMIT;