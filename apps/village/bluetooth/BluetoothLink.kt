@file:Suppress("DEPRECATION")
package com.hearthandhowl.game

import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothSocket
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import kotlin.concurrent.thread

/** Only transports bytes between a paired RFCOMM connection and Godot's local socket. */
object BluetoothLink {
    private val loopback = InetAddress.getByName("127.0.0.1")
    private val open = mutableSetOf<Closeable>()
    @Volatile private var generation = 0
    @Volatile private var issue = ""
    private fun service(slot: Int) = UUID.fromString("479d091a-63a1-4126-8e5a-728d341ca10$slot")
    private fun adapter() = checkNotNull(BluetoothAdapter.getDefaultAdapter()) { "Bluetooth unavailable" }

    @JvmStatic fun devices(activity: Activity): String {
        val output = JSONObject()
        try {
            val permission = "android.permission.BLUETOOTH_CONNECT"
            if (Build.VERSION.SDK_INT >= 31 && activity.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                activity.runOnUiThread { activity.requestPermissions(arrayOf(permission), 7413) }
                output.put("error", "Allow Nearby devices, then tap Refresh.")
            } else {
                val radio = adapter()
                check(radio.isEnabled) { "Enable Bluetooth, then tap Refresh." }
                val list = JSONArray()
                for (peer in radio.bondedDevices) {
                    list.put(JSONObject().put("name", peer.name ?: peer.address).put("address", peer.address))
                }
                output.put("devices", list)
            }
        } catch (e: Exception) {
            output.put("error", e.message ?: "Bluetooth unavailable")
        }
        return output.toString()
    }

    @JvmStatic @Synchronized fun stop() {
        generation++
        open.toList().forEach { close(it) }
        issue = ""
    }
    @JvmStatic fun status() = issue

    @Synchronized private fun <T: Closeable> track(id: Int, socket: T): T {
        if (generation != id) {
            socket.close()
            error("Stopped")
        }
        open.add(socket)
        return socket
    }

    @Synchronized private fun close(socket: Closeable) {
        open.remove(socket)
        runCatching { socket.close() }
    }

    private fun pipe(radio: BluetoothSocket, local: Socket) {
        local.tcpNoDelay = true
        thread(isDaemon = true) {
            try {
                radio.inputStream.copyTo(local.getOutputStream())
            } catch (_: Exception) {
                // Either end can disconnect first.
            } finally {
                close(local)
                close(radio)
            }
        }
        local.getInputStream().copyTo(radio.outputStream)
    }

    @JvmStatic fun listen(port: Int): Int {
        stop()
        val id = generation
        var slots = 0
        for (slot in 1..5) {
            try {
                val server = track(id, adapter().listenUsingRfcommWithServiceRecord("Hollow $slot", service(slot)))
                slots++
                thread(isDaemon = true) {
                    while (id == generation) {
                        val radio = try { track(id, server.accept()) } catch (_: Exception) { break }
                        try {
                            val local = track(id, Socket(loopback, port))
                            try { pipe(radio, local) } finally { close(local) }
                        } catch (_: Exception) {
                            // Reopen the slot on disconnect.
                        } finally { close(radio) }
                    }
                }
            } catch (e: Exception) {
                if (slots == 0) issue = e.message ?: "Unable to listen"
                break
            }
        }
        return slots
    }

    @JvmStatic fun dial(address: String, slot: Int): Int {
        stop()
        val id = generation
        try {
            require(slot in 1..5)
            val peer = adapter().getRemoteDevice(address)
            val server = track(id, ServerSocket(0, 1, loopback))
            thread(isDaemon = true) {
                while (generation == id) {
                    val local = try { track(id, server.accept()) } catch (_: Exception) { break }
                    try {
                        val radio = track(id, peer.createRfcommSocketToServiceRecord(service(slot)))
                        try {
                            radio.connect()
                            issue = ""
                            pipe(radio, local)
                        } finally { close(radio) }
                    } catch (_: Exception) {
                        if (id == generation) issue = "Check the host and choose a free Bluetooth slot."
                    } finally { close(local) }
                }
            }
            return server.localPort
        } catch (e: Exception) {
            issue = e.message ?: "Unable to connect"
            return 0
        }
    }
}
