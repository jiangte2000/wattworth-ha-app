import asyncio
import importlib.util
import sys
import types
import unittest
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace as NS

spec=importlib.util.spec_from_file_location('relay',Path(__file__).resolve().parents[1]/'backend/heater_relay.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Store:
 def __init__(self,*args): self.data=None;self.fail=False;self.writes=0
 async def async_load(self):return deepcopy(self.data)
 async def async_save(self,data):
  if self.fail:raise OSError('simulated failure')
  self.data=deepcopy(data);self.writes+=1
class Measurements(unittest.IsolatedAsyncioTestCase):
 def setUp(self):
  self.states={m.DEFAULT_ENTITY:NS(state='off',attributes={}), 'sensor.temp':NS(state='60',attributes={'unit_of_measurement':'°C'})}
  for eid,unit in [('sensor.energy','Wh'),('sensor.power','kW'),('sensor.current','mA')]:self.states[eid]=NS(state='12',attributes={'unit_of_measurement':unit})
  self.published=[]
  self.h=NS(data={},states=NS(get=self.states.get,async_set=lambda *args:self.published.append(args)))
  self.store=Store();self.manager=m.HeaterRelay(self.h,self.store)
 async def test_legacy_migration_retains_switch_temperature_revision(self):
  old={'entity_id':m.DEFAULT_ENTITY,'temperature_entity':'sensor.temp','revision':7}
  self.store.data=old.copy();await self.manager.load()
  for key,value in old.items():self.assertEqual(self.manager.state[key],value)
  self.assertEqual(self.manager.state['energy_entity'],m.MEASUREMENTS['energy_entity'][0]);self.assertEqual(self.store.writes,0)
  self.assertEqual(self.published[-1][0],m.ENTITY_SENSOR)
 async def test_save_restore_and_legacy_client_preserve_measurements(self):
  await self.manager.load()
  result=await self.manager.save(m.DEFAULT_ENTITY,0,'sensor.temp',energy_entity='sensor.energy',power_entity='sensor.power',current_entity='sensor.current')
  restored=m.HeaterRelay(self.h,self.store);await restored.load();self.assertEqual(restored.state,result)
  old_client=await restored.save(m.DEFAULT_ENTITY,1)
  self.assertEqual(old_client,result);self.assertEqual(self.store.writes,1)
  self.assertEqual(self.published[-1][2]['energy_entity'],'sensor.energy')
  self.assertEqual(self.states[m.DEFAULT_ENTITY].state,'off')
 async def test_invalid_unit_and_missing_sensor_are_atomic(self):
  before=deepcopy(self.manager.state)
  for kwargs in [{'energy_entity':'sensor.power'},{'power_entity':'sensor.missing'},{'current_entity':'light.heater'},{'energy_entity':None},{'current_entity':'sensor.Bad'}]:
   with self.assertRaises(m.InvalidMeasurementSensor):await self.manager.save(m.DEFAULT_ENTITY,0,**kwargs)
   self.assertEqual(self.manager.state,before);self.assertEqual(self.store.writes,0)
 async def test_failure_and_stale_revision_do_not_change_state(self):
  before=deepcopy(self.manager.state);self.store.fail=True
  with self.assertRaises(OSError):await self.manager.save(m.DEFAULT_ENTITY,0,energy_entity='sensor.energy')
  self.assertEqual(self.manager.state,before);self.assertEqual(self.published,[])
  self.store.fail=False
  with self.assertRaises(ValueError):await self.manager.save(m.DEFAULT_ENTITY,2,energy_entity='sensor.energy')
  self.assertEqual(self.store.writes,0)
 async def test_empty_mapping_stays_empty_after_restart(self):
  result=await self.manager.save(m.DEFAULT_ENTITY,0,energy_entity='',power_entity='',current_entity='')
  restored=m.HeaterRelay(self.h,self.store);await restored.load();self.assertEqual(restored.state,result)
  self.assertEqual(restored.state['energy_entity'],'')
 async def test_websocket_admin_guard(self):
  registry={}
  def command(schema):
   def deco(fn):registry[schema['type']]=fn;return fn
   return deco
  ws=NS(websocket_command=command,async_response=lambda fn:fn,async_register_command=lambda *args:None)
  patches={name:types.ModuleType(name) for name in ['homeassistant','homeassistant.components','homeassistant.core','homeassistant.helpers','homeassistant.helpers.storage','voluptuous']}
  patches['homeassistant.components'].websocket_api=ws;patches['homeassistant.core'].callback=lambda fn:fn
  patches['homeassistant.helpers.storage'].Store=Store;patches['voluptuous'].Required=lambda key:key;patches['voluptuous'].Optional=lambda key:key
  from unittest.mock import patch
  with patch.dict(sys.modules,patches):
   await m.async_setup_heater_relay(self.h)
   errors=[];conn=NS(user=NS(is_admin=False),send_error=lambda *args:errors.append(args),send_result=lambda *args:self.fail('unauthorized result'))
   registry['kinetic_dashboard/heater_relay/get'](self.h,conn,{'id':1})
   await registry['kinetic_dashboard/heater_relay/save'](self.h,conn,{'id':2,'entity_id':m.DEFAULT_ENTITY,'revision':0,'energy_entity':'sensor.energy'})
   self.assertEqual([e[1] for e in errors],['unauthorized','unauthorized']);self.assertEqual(self.h.data[m.KEY].store.writes,0)

if __name__=='__main__':unittest.main()
