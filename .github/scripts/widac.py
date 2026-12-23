# Udaje telefon z niezależną obsługą Bonjour: sprawdza, czy aplikacja z Windows jest widoczna w sieci pod poprawną nazwą.
import sys
import time
from zeroconf import ServiceBrowser, Zeroconf

TYPE = '_doroszmelodie._tcp.local.'
names = []


class Seen:
    def add_service(self, zc, kind, name):
        names.append(name[:-len(TYPE) - 1])

    def update_service(self, zc, kind, name):
        pass

    def remove_service(self, zc, kind, name):
        pass


zc = Zeroconf()
ServiceBrowser(zc, TYPE, Seen())
end = time.time() + int(sys.argv[1] if len(sys.argv) > 1 else 90)
while time.time() < end and not any('|' in n for n in names):
    time.sleep(0.5)
print('w sieci:', names)
info = zc.get_service_info(TYPE, f'{names[0]}.{TYPE}', 5000) if names else None
print('port i adres:', info and info.port, info and info.parsed_addresses())
zc.close()
sys.exit(0 if info and info.port == 47474 and names[0].endswith('|' + info.parsed_addresses()[0]) else 1)
