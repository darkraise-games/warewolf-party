extends RefCounted

# Five base32 characters cover every private IPv4 address. Keep the room's
# eight random hex characters intact so a single invitation works offline.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


static func prefix(ip):
	if not ip.is_valid_ip_address() or ":" in ip:
		return ""
	var octets = ip.split(".")
	var first = int(octets[0])
	var second = int(octets[1])
	var suffix = (int(octets[2]) << 8) | int(octets[3])
	var number
	if first == 10:
		number = (second << 16) | suffix
	elif first == 172 and second >= 16 and second <= 31:
		number = 0x1000000 | ((second - 16) << 16) | suffix
	elif first == 192 and second == 168:
		number = 0x1100000 | suffix
	else:
		return ""
	var out = ""
	for shift in [20, 15, 10, 5, 0]:
		out += ALPHABET[(number >> shift) & 31]
	return out


static func invite(ip, code):
	var network = prefix(ip)
	if not network or code.length() != 8:
		return code
	return network + "-" + code.left(4) + "-" + code.right(4)


static func decode(value):
	var clean = value.strip_edges().to_upper().replace("-", "").replace(" ", "")
	if clean.length() != 13 or not clean.right(8).is_valid_hex_number():
		return {}
	var number = 0
	for letter in clean.left(5):
		var digit = ALPHABET.find(letter)
		if digit < 0:
			return {}
		number = (number << 5) | digit
	var ip
	if number < 0x1000000:
		ip = "10." + str(number >> 16)
	elif number < 0x1100000:
		ip = "172." + str(16 + ((number >> 16) & 15))
	elif number < 0x1110000:
		ip = "192.168"
	else:
		return {}
	ip += ".%d.%d" % [(number >> 8) & 255, number & 255]
	return {"ip": ip, "code": clean.right(8)}
