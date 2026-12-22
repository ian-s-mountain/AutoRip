#!/usr/bin/perl
# Affiche l'indicateur de protection que le lecteur annonce pour le DVD insere :
#   0 = aucune, 1 = CSS/CPPM, 2 = CPRM, autre = autre systeme de protection.
# Simple lecture d'une information (ioctl DVD_READ_STRUCT, structure
# « copyright ») : aucune cle n'est demandee, rien n'est dechiffre.
# Node.js ne sait pas faire d'ioctl ; perl est toujours present sur Debian/Ubuntu.
use strict;
use warnings;
use Fcntl qw(O_RDONLY O_NONBLOCK);

my $DVD_READ_STRUCT      = 0x5390;    # <linux/cdrom.h>
my $DVD_STRUCT_COPYRIGHT = 0x01;

my $device = shift // die "usage: $0 /dev/sr0\n";
sysopen(my $fh, $device, O_RDONLY | O_NONBLOCK) or die "open $device: $!\n";

# struct dvd_copyright { __u8 type; __u8 layer_num; __u8 cpst; __u8 rmi; },
# dans une union dvd_struct d'un peu plus de 2 Ko : le tampon est plus grand.
my $buf = pack("C4", $DVD_STRUCT_COPYRIGHT, 0, 0, 0) . ("\0" x 4092);
defined(ioctl($fh, $DVD_READ_STRUCT, $buf)) or die "ioctl DVD_READ_STRUCT: $!\n";
print unpack("x2 C", $buf), "\n";
