"""Persistent heater relay selection; administrator-only editing."""
import asyncio
import re
from copy import deepcopy

KEY = 'kinetic_watt_worth_heater_relay'
DEFAULT_ENTITY = 'switch.wifizhi_neng_ji_liang_hw_switch'
MEASUREMENTS = {
    'energy_entity': ('sensor.wifizhi_neng_ji_liang_hw_total_energy', ('kWh', 'Wh')),
    'power_entity': ('sensor.wifizhi_neng_ji_liang_hw_power', ('W', 'kW')),
    'current_entity': ('sensor.wifizhi_neng_ji_liang_hw_current', ('A', 'mA')),
}
ENTITY_SENSOR = 'sensor.kinetic_wattworth_entities'


class InvalidMeasurementSensor(ValueError):
    """Invalid energy, power or current sensor mapping."""


def valid_measurement(value):
    if not isinstance(value, str):
        raise InvalidMeasurementSensor('Select a sensor entity or leave the field empty.')
    value = value.strip()
    if value and not re.fullmatch(r'sensor\.[a-z0-9_]+', value):
        raise InvalidMeasurementSensor('Select a sensor entity or leave the field empty.')
    return value


def valid_entity(value):
    if not isinstance(value, str) or not re.fullmatch(r'switch\.[a-z0-9_]+', value):
        raise ValueError('Select a switch entity.')
    return value


class InvalidTemperatureSensor(ValueError):
    """An optional sensor mapping is not a valid temperature sensor."""


def valid_temperature(value):
    if not isinstance(value, str):
        raise InvalidTemperatureSensor('Select a temperature sensor or leave the field empty.')
    value = value.strip()
    if value and not re.fullmatch(r'sensor\.[a-z0-9_]+', value):
        raise InvalidTemperatureSensor('Select a temperature sensor or leave the field empty.')
    return value


def relay_entity(hass):
    manager = hass.data.get(KEY)
    return manager.state['entity_id'] if manager else DEFAULT_ENTITY


class HeaterRelay:
    def __init__(self, hass, store):
        self.hass, self.store = hass, store
        self.state = {'entity_id': DEFAULT_ENTITY, 'revision': 0, 'temperature_entity': '', **{key: default for key, (default, _) in MEASUREMENTS.items()}}
        self.lock = asyncio.Lock()

    async def load(self):
        saved = await self.store.async_load()
        if saved is not None:
            if not isinstance(saved, dict) or type(saved.get('revision')) is not int or saved['revision'] < 0:
                raise ValueError('Invalid heater relay settings')
            self.state = {'entity_id': valid_entity(saved.get('entity_id')), 'revision': saved['revision'], 'temperature_entity': valid_temperature(saved.get('temperature_entity', '')), **{key: valid_measurement(saved.get(key, default)) for key, (default, _) in MEASUREMENTS.items()}}

        self.publish_entities()

    def publish_entities(self):
        self.hass.states.async_set(ENTITY_SENSOR, 'configured', {
            'friendly_name': 'WattWorth measurement entities',
            'revision': self.state['revision'],
            **{key: self.state[key] for key in MEASUREMENTS},
        })

    async def save(self, entity_id, revision, temperature_entity=None, **sensors):
        entity_id = valid_entity(entity_id)
        if type(revision) is not int:
            raise ValueError('Invalid revision')
        async with self.lock:
            if revision != self.state['revision']:
                raise ValueError('Settings changed on another device. Reload and try again.')
            entity = self.hass.states.get(entity_id)
            if entity is None or entity.state not in ('on', 'off'):
                raise ValueError('The switch entity does not exist or is unavailable.')
            temperature_entity = self.state.get('temperature_entity', '') if temperature_entity is None else valid_temperature(temperature_entity)
            if temperature_entity:
                sensor = self.hass.states.get(temperature_entity)
                attributes = getattr(sensor, 'attributes', {}) if sensor is not None else {}
                if sensor is None or not (attributes.get('device_class') == 'temperature' or attributes.get('unit_of_measurement') in ('°C', '°F', 'K')):
                    raise InvalidTemperatureSensor('Select an existing temperature sensor.')
            measurements = {key: valid_measurement(sensors.get(key, self.state[key])) for key in MEASUREMENTS}
            for key, target in measurements.items():
                if target and target != self.state[key]:
                    sensor = self.hass.states.get(target)
                    if sensor is None or getattr(sensor, 'attributes', {}).get('unit_of_measurement') not in MEASUREMENTS[key][1]:
                        raise InvalidMeasurementSensor('Select energy in kWh/Wh, power in W/kW and current in A/mA.')
            if entity_id == self.state['entity_id'] and temperature_entity == self.state.get('temperature_entity', '') and measurements == {key: self.state[key] for key in MEASUREMENTS}:
                return deepcopy(self.state)
            updated = {'entity_id': entity_id, 'revision': revision + 1, 'temperature_entity': temperature_entity, **measurements}
            await self.store.async_save(updated)
            self.state = updated
            self.publish_entities()
            scheduler = self.hass.data.get('kinetic_hot_water_scheduler')
            if scheduler:
                scheduler.publish('relay_changed')
            # No relay command on save. The next scheduled check uses the new relay.
            return deepcopy(updated)


async def async_setup_heater_relay(hass):
    if KEY in hass.data:
        return
    import voluptuous as vol
    from homeassistant.components import websocket_api
    from homeassistant.core import callback
    from homeassistant.helpers.storage import Store
    manager = HeaterRelay(hass, Store(hass, 1, KEY))
    await manager.load()
    hass.data[KEY] = manager

    @websocket_api.websocket_command({'type': 'kinetic_dashboard/heater_relay/get'})
    @callback
    def ws_get(_hass, connection, msg):
        if not connection.user or not connection.user.is_admin:
            connection.send_error(msg['id'], 'unauthorized', 'Only administrators can edit the heater relay.')
            return
        connection.send_result(msg['id'], deepcopy(manager.state))

    @websocket_api.websocket_command({
        'type': 'kinetic_dashboard/heater_relay/save',
        vol.Required('entity_id'): str, vol.Required('revision'): int,
        vol.Optional('temperature_entity'): str,
        **{vol.Optional(key): str for key in MEASUREMENTS},
    })
    @websocket_api.async_response
    async def ws_save(_hass, connection, msg):
        if not connection.user or not connection.user.is_admin:
            connection.send_error(msg['id'], 'unauthorized', 'Only administrators can edit the heater relay.')
            return
        try:
            result = await manager.save(msg['entity_id'], msg['revision'], msg.get('temperature_entity'), **{key: msg[key] for key in MEASUREMENTS if key in msg})
            connection.send_result(msg['id'], result)
        except InvalidMeasurementSensor as error:
            connection.send_error(msg['id'], 'invalid_measurement_sensor', str(error))
        except InvalidTemperatureSensor as error:
            connection.send_error(msg['id'], 'invalid_temperature_sensor', str(error))
        except ValueError as error:
            connection.send_error(msg['id'], 'invalid_heater_relay', str(error))
        except Exception:
            connection.send_error(msg['id'], 'heater_relay_storage_error', 'Could not save the heater relay.')

    websocket_api.async_register_command(hass, ws_get)
    websocket_api.async_register_command(hass, ws_save)
